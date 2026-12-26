from fastapi import APIRouter, HTTPException, status

from app.pipeline.models import (
    DocumentChunk,
    IngestionRequest,
    IngestionResponse,
    IngestionStatus,
    ReindexRequest,
)
from app.pipeline.service import pipeline_service

router = APIRouter(prefix="/pipeline", tags=["pipeline"])


@router.post("/ingest", response_model=IngestionResponse)
async def ingest_document(req: IngestionRequest) -> IngestionResponse:
    return await pipeline_service.ingest(req)


@router.post("/reindex", response_model=IngestionResponse)
async def reindex_document(req: ReindexRequest) -> IngestionResponse:
    return await pipeline_service.reindex(req)


@router.get("/status/{tenant_id}/{document_id}")
async def get_ingestion_status(tenant_id: str, document_id: str) -> dict[str, str]:
    doc_status = pipeline_service.get_status(tenant_id, document_id)
    if doc_status is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document ingestion record not found.",
        )
    return {
        "tenant_id": tenant_id,
        "document_id": document_id,
        "status": doc_status.value,
    }


@router.get("/chunks/{tenant_id}/{document_id}", response_model=list[DocumentChunk])
async def get_document_chunks(tenant_id: str, document_id: str) -> list[DocumentChunk]:
    return pipeline_service.get_chunks(tenant_id, document_id)
