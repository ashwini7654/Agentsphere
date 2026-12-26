from enum import Enum
from pydantic import BaseModel, Field


class IngestionStatus(str, Enum):
    PENDING = "pending"
    PROCESSING = "processing"
    INDEXED = "indexed"
    FAILED = "failed"


class ChunkMetadata(BaseModel):
    tenant_id: str
    document_id: str
    source: str
    chunk_index: int
    char_offset: int


class DocumentChunk(BaseModel):
    id: str
    text: str
    metadata: ChunkMetadata
    embedding: list[float]


class IngestionRequest(BaseModel):
    tenant_id: str = Field(min_length=1)
    document_id: str = Field(min_length=1)
    filename: str = Field(min_length=1)
    content: str = Field(default="")
    chunk_size: int = Field(default=500, ge=50, le=4000)
    chunk_overlap: int = Field(default=100, ge=0, le=1000)


class ReindexRequest(BaseModel):
    tenant_id: str = Field(min_length=1)
    document_id: str = Field(min_length=1)
    filename: str | None = None
    content: str | None = None
    chunk_size: int = Field(default=500, ge=50, le=4000)
    chunk_overlap: int = Field(default=100, ge=0, le=1000)


class IngestionResponse(BaseModel):
    tenant_id: str
    document_id: str
    source: str
    status: IngestionStatus
    chunk_count: int
    embedding_dimension: int
    chunks: list[DocumentChunk] = Field(default_factory=list)
