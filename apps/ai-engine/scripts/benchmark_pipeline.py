import asyncio
import time

from app.pipeline.models import IngestionRequest
from app.pipeline.service import IngestionPipelineService


async def run_benchmark(num_docs: int = 50) -> None:
    service = IngestionPipelineService()
    sample_text = (
        "AgentSphere orchestrates multi-tenant AI agents with strict RBAC, "
        "encrypted secrets, and deterministic workflow execution. "
    ) * 15

    start = time.perf_counter()
    total_chunks = 0

    for i in range(num_docs):
        res = await service.ingest(
            IngestionRequest(
                tenant_id="bench-tenant",
                document_id=f"bench-doc-{i}",
                filename=f"doc_{i}.md",
                content=sample_text,
                chunk_size=300,
                chunk_overlap=50,
            )
        )
        total_chunks += res.chunk_count

    elapsed = time.perf_counter() - start
    docs_per_sec = num_docs / elapsed if elapsed > 0 else 0.0
    chunks_per_sec = total_chunks / elapsed if elapsed > 0 else 0.0

    print(
        f"Benchmark: {num_docs} docs ({total_chunks} chunks) ingested in {elapsed:.3f}s "
        f"| {docs_per_sec:.2f} docs/sec | {chunks_per_sec:.2f} chunks/sec"
    )


if __name__ == "__main__":
    asyncio.run(run_benchmark())
