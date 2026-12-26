import os
import re
from fastapi import HTTPException, status

from app.config import settings
from app.pipeline.models import ChunkMetadata


def sanitize_filename(filename: str) -> str:
    base = os.path.basename(filename.strip())
    sanitized = re.sub(r"[^A-Za-z0-9._-]", "_", base)
    if not sanitized or sanitized in {".", ".."}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid filename.",
        )
    return sanitized


def validate_file(filename: str, content_bytes: bytes) -> str:
    safe_name = sanitize_filename(filename)
    _, ext = os.path.splitext(safe_name.lower())

    if ext not in settings.allowed_extensions:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Unsupported file extension '{ext or 'none'}'. Allowed: {sorted(settings.allowed_extensions)}",
        )

    if len(content_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File content cannot be empty.",
        )

    if len(content_bytes) > settings.max_file_size_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"File exceeds maximum allowed size of {settings.max_file_size_bytes} bytes.",
        )

    return safe_name


def extract_text(safe_filename: str, content_bytes: bytes) -> str:
    _, ext = os.path.splitext(safe_filename.lower())
    if ext == ".pdf":
        # Extract printable ASCII/UTF-8 text runs for lightweight PDFs or plain-text test payloads
        decoded = content_bytes.decode("utf-8", errors="ignore")
        cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", " ", decoded).strip()
        if not cleaned:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to extract text from PDF document.",
            )
        return cleaned

    return content_bytes.decode("utf-8", errors="replace")


def chunk_text(
    text: str,
    tenant_id: str,
    document_id: str,
    source: str,
    chunk_size: int = 500,
    chunk_overlap: int = 100,
) -> list[tuple[str, ChunkMetadata]]:
    if chunk_overlap >= chunk_size:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="chunk_overlap must be strictly less than chunk_size.",
        )

    normalized = text.strip()
    if not normalized:
        return []

    chunks: list[tuple[str, ChunkMetadata]] = []
    step = chunk_size - chunk_overlap
    offset = 0
    chunk_index = 0

    while offset < len(normalized):
        end = min(offset + chunk_size, len(normalized))
        segment = normalized[offset:end]
        meta = ChunkMetadata(
            tenant_id=tenant_id,
            document_id=document_id,
            source=source,
            chunk_index=chunk_index,
            char_offset=offset,
        )
        chunks.append((segment, meta))
        if end == len(normalized):
            break
        offset += step
        chunk_index += 1

    return chunks
