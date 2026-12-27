import os
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Settings:
    allowed_extensions: frozenset[str] = field(
        default_factory=lambda: frozenset({".txt", ".md", ".pdf", ".docx", ".csv"})
    )
    max_file_size_bytes: int = int(os.getenv("MAX_FILE_SIZE_BYTES", str(10 * 1024 * 1024)))
    default_chunk_size: int = int(os.getenv("DEFAULT_CHUNK_SIZE", "500"))
    default_chunk_overlap: int = int(os.getenv("DEFAULT_CHUNK_OVERLAP", "100"))
    embedding_dimension: int = 1536
    openai_api_key: str | None = os.getenv("OPENAI_API_KEY") or None
    gemini_api_key: str | None = os.getenv("GEMINI_API_KEY") or None
    gateway_timeout_seconds: float = float(os.getenv("GATEWAY_TIMEOUT_SECONDS", "15.0"))
    gateway_max_retries: int = int(os.getenv("GATEWAY_MAX_RETRIES", "2"))
    gateway_retry_base_delay: float = float(os.getenv("GATEWAY_RETRY_BASE_DELAY", "0.05"))


settings = Settings()
