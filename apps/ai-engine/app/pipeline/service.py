from app.config import settings
from app.pipeline.chunker import chunk_text, extract_text, validate_file
from app.pipeline.embeddings import EmbeddingAdapter, get_embedding_adapter
from app.pipeline.models import (
    DocumentChunk,
    IngestionRequest,
    IngestionResponse,
    IngestionStatus,
    ReindexRequest,
)


class IngestionPipelineService:
    def __init__(self, embedder: EmbeddingAdapter | None = None) -> None:
        self.embedder = embedder or get_embedding_adapter()
        # Tenant-isolated store keyed by (tenant_id, document_id)
        self._chunks: dict[tuple[str, str], list[DocumentChunk]] = {}
        self._sources: dict[tuple[str, str], tuple[str, str]] = {}
        self._statuses: dict[tuple[str, str], IngestionStatus] = {}

    async def ingest(self, req: IngestionRequest) -> IngestionResponse:
        return await self.ingest_bytes(
            tenant_id=req.tenant_id,
            document_id=req.document_id,
            filename=req.filename,
            content_bytes=req.content.encode("utf-8"),
            chunk_size=req.chunk_size,
            chunk_overlap=req.chunk_overlap,
        )

    async def ingest_bytes(
        self,
        *,
        tenant_id: str,
        document_id: str,
        filename: str,
        content_bytes: bytes,
        chunk_size: int = 500,
        chunk_overlap: int = 100,
    ) -> IngestionResponse:
        key = (tenant_id, document_id)
        self._statuses[key] = IngestionStatus.PENDING

        safe_name = validate_file(filename, content_bytes)

        self._statuses[key] = IngestionStatus.PROCESSING
        try:
            text = extract_text(safe_name, content_bytes)
            raw_chunks = chunk_text(
                text=text,
                tenant_id=tenant_id,
                document_id=document_id,
                source=safe_name,
                chunk_size=chunk_size,
                chunk_overlap=chunk_overlap,
            )
            vectors = await self.embedder.embed_texts([c[0] for c in raw_chunks])

            doc_chunks = [
                DocumentChunk(
                    id=f"{document_id}:{meta.chunk_index}",
                    text=segment,
                    metadata=meta,
                    embedding=vec,
                )
                for (segment, meta), vec in zip(raw_chunks, vectors)
            ]

            # Idempotent replacement for (tenant_id, document_id)
            self._chunks[key] = doc_chunks
            self._sources[key] = (safe_name, text)
            self._statuses[key] = IngestionStatus.INDEXED

            return IngestionResponse(
                tenant_id=tenant_id,
                document_id=document_id,
                source=safe_name,
                status=IngestionStatus.INDEXED,
                chunk_count=len(doc_chunks),
                embedding_dimension=self.embedder.dimension,
                chunks=doc_chunks,
            )
        except Exception:
            self._statuses[key] = IngestionStatus.FAILED
            raise

    async def reindex(self, req: ReindexRequest) -> IngestionResponse:
        key = (req.tenant_id, req.document_id)
        prev_source = self._sources.get(key)
        filename = req.filename or (prev_source[0] if prev_source else "document.txt")
        content = req.content if req.content is not None else (prev_source[1] if prev_source else "")

        return await self.ingest(
            IngestionRequest(
                tenant_id=req.tenant_id,
                document_id=req.document_id,
                filename=filename,
                content=content,
                chunk_size=req.chunk_size,
                chunk_overlap=req.chunk_overlap,
            )
        )

    def get_status(self, tenant_id: str, document_id: str) -> IngestionStatus | None:
        return self._statuses.get((tenant_id, document_id))

    def get_chunks(self, tenant_id: str, document_id: str) -> list[DocumentChunk]:
        return list(self._chunks.get((tenant_id, document_id), []))


pipeline_service = IngestionPipelineService()
