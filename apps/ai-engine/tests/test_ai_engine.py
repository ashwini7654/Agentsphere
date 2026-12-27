import asyncio
import math
import pytest
from httpx import ASGITransport, AsyncClient

from app.gateway.models import ChatMessage, ChatRequest
from app.gateway.providers import DeterministicMockProvider, ProviderError
from app.gateway.service import ModelGatewayService
from app.main import app


@pytest.mark.anyio
async def test_valid_file_ingestion_and_1536_dim_embeddings():
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        resp = await client.post(
            "/pipeline/ingest",
            json={
                "tenant_id": "tenant-1",
                "document_id": "doc-1",
                "filename": "../policy/Security Guide.md",
                "content": "AgentSphere enforces strict tenant isolation and encrypted secrets. " * 6,
                "chunk_size": 120,
                "chunk_overlap": 20,
            },
        )
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "indexed"
        assert data["source"] == "Security_Guide.md"
        assert data["embedding_dimension"] == 1536
        assert data["chunk_count"] >= 3

        first_chunk = data["chunks"][0]
        assert len(first_chunk["embedding"]) == 1536
        norm = math.sqrt(sum(v * v for v in first_chunk["embedding"]))
        assert abs(norm - 1.0) < 1e-3
        assert first_chunk["metadata"]["tenant_id"] == "tenant-1"
        assert first_chunk["metadata"]["document_id"] == "doc-1"
        assert first_chunk["metadata"]["chunk_index"] == 0
        assert first_chunk["metadata"]["char_offset"] == 0


@pytest.mark.anyio
async def test_unsupported_file_rejection_and_empty_validation():
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        bad_ext = await client.post(
            "/pipeline/ingest",
            json={
                "tenant_id": "tenant-1",
                "document_id": "doc-bad",
                "filename": "payload.exe",
                "content": "binary",
            },
        )
        assert bad_ext.status_code == 415

        empty_file = await client.post(
            "/pipeline/ingest",
            json={
                "tenant_id": "tenant-1",
                "document_id": "doc-empty",
                "filename": "notes.txt",
                "content": "",
            },
        )
        assert empty_file.status_code == 400


@pytest.mark.anyio
async def test_chunking_overlap_and_idempotent_reindex():
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        text = "".join(f"Segment-{i:02d} " for i in range(40))
        ingest = await client.post(
            "/pipeline/ingest",
            json={
                "tenant_id": "tenant-overlap",
                "document_id": "doc-overlap",
                "filename": "guide.txt",
                "content": text,
                "chunk_size": 100,
                "chunk_overlap": 25,
            },
        )
        assert ingest.status_code == 200
        chunks = ingest.json()["chunks"]
        assert chunks[1]["metadata"]["char_offset"] == 75
        assert chunks[0]["text"][-25:] == chunks[1]["text"][:25]

        # Idempotent reindex with shorter content replaces old chunks cleanly
        reindex = await client.post(
            "/pipeline/reindex",
            json={
                "tenant_id": "tenant-overlap",
                "document_id": "doc-overlap",
                "filename": "guide.txt",
                "content": "Short updated policy content.",
                "chunk_size": 100,
                "chunk_overlap": 10,
            },
        )
        assert reindex.status_code == 200
        assert reindex.json()["chunk_count"] == 1

        stored = await client.get("/pipeline/chunks/tenant-overlap/doc-overlap")
        assert stored.status_code == 200
        assert len(stored.json()) == 1
        assert stored.json()[0]["text"] == "Short updated policy content."


@pytest.mark.anyio
async def test_gateway_health_providers_and_sse_streaming():
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        health = await client.get("/gateway/health")
        assert health.status_code == 200
        assert health.json()["status"] == "ok"

        providers = await client.get("/gateway/providers/status")
        assert providers.status_code == 200
        assert len(providers.json()) == 2

        chat = await client.post(
            "/gateway/chat",
            json={
                "tenant_id": "tenant-1",
                "model": "gpt-4o-mini",
                "messages": [{"role": "user", "content": "Summarize agent status"}],
            },
        )
        assert chat.status_code == 200
        chat_data = chat.json()
        assert chat_data["usage"]["total_tokens"] > 0
        assert chat_data["usage"]["cost_usd"] >= 0

        async with client.stream(
            "POST",
            "/gateway/chat/stream",
            json={
                "tenant_id": "tenant-1",
                "model": "gpt-4o-mini",
                "messages": [{"role": "user", "content": "Stream hello"}],
            },
        ) as stream_resp:
            assert stream_resp.status_code == 200
            body = (await stream_resp.aread()).decode("utf-8")
            assert "event: token" in body
            assert "event: done" in body
            assert '"usage"' in body


@pytest.mark.anyio
async def test_gateway_retry_and_fallback_on_timeout_or_5xx():
    class FailingPrimaryProvider:
        name = "failing-primary"
        configured = True
        mode = "mock"

        def __init__(self) -> None:
            self.calls = 0

        async def complete(self, req: ChatRequest):
            self.calls += 1
            if self.calls == 1:
                raise ProviderError("Upstream 503", status_code=503)
            await asyncio.sleep(0.2)
            return "too slow", None  # pragma: no cover

        async def stream(self, req: ChatRequest):
            raise ProviderError("Stream 503", status_code=503)
            yield ""  # pragma: no cover

    primary = FailingPrimaryProvider()
    secondary = DeterministicMockProvider(name="fallback-secondary")
    gateway = ModelGatewayService(
        primary=primary,
        secondary=secondary,
        max_retries=1,
        retry_base_delay=0.01,
        default_timeout=0.05,
    )

    resp = await gateway.chat(
        ChatRequest(
            tenant_id="tenant-1",
            model="gpt-4o",
            messages=[ChatMessage(role="user", content="Test fallback")],
        )
    )

    assert primary.calls == 2
    assert resp.fallback_used is True
    assert resp.provider == "fallback-secondary"
    assert resp.attempts == 3
    assert resp.usage.total_tokens > 0
    assert resp.usage.cost_usd > 0


@pytest.mark.anyio
async def test_multipart_file_upload_and_validation():
    async with AsyncClient(
        transport=ASGITransport(app=app), base_url="http://test"
    ) as client:
        upload = await client.post(
            "/pipeline/ingest/upload",
            data={
                "tenant_id": "tenant-upload",
                "document_id": "doc-md-1",
                "chunk_size": "200",
                "chunk_overlap": "50",
            },
            files={"file": ("runbook.md", b"# Incident Runbook\nCheck health endpoints first.", "text/markdown")},
        )
        assert upload.status_code == 200
        body = upload.json()
        assert body["status"] == "indexed"
        assert body["chunk_count"] >= 1
        assert body["source"] == "runbook.md"

        bad = await client.post(
            "/pipeline/ingest/upload",
            data={"tenant_id": "tenant-upload", "document_id": "doc-bad"},
            files={"file": ("malware.exe", b"MZ...", "application/octet-stream")},
        )
        assert bad.status_code == 415
