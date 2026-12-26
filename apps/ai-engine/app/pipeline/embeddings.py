import hashlib
import math
from typing import Protocol

import httpx

from app.config import settings


class EmbeddingAdapter(Protocol):
    dimension: int

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        ...


class DeterministicMockEmbeddingAdapter:
    """Produces deterministic L2-normalized 1536-dim vectors matching pgvector."""

    def __init__(self, dimension: int = 1536) -> None:
        self.dimension = dimension

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for text in texts:
            digest = hashlib.sha256(text.encode("utf-8")).digest()
            raw: list[float] = []
            for i in range(self.dimension):
                byte_val = digest[i % len(digest)]
                # Map deterministically into [-1.0, 1.0]
                raw.append(((byte_val + (i % 31)) % 256) / 127.5 - 1.0)
            norm = math.sqrt(sum(v * v for v in raw)) or 1.0
            vectors.append([round(v / norm, 6) for v in raw])
        return vectors


class OpenAIEmbeddingAdapter:
    """Provider embedding adapter when OPENAI_API_KEY is configured."""

    def __init__(self, api_key: str, dimension: int = 1536) -> None:
        self.api_key = api_key
        self.dimension = dimension

    async def embed_texts(self, texts: list[str]) -> list[list[float]]:
        async with httpx.AsyncClient(timeout=15.0) as client:
            resp = await client.post(
                "https://api.openai.com/v1/embeddings",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={"model": "text-embedding-3-small", "input": texts},
            )
            resp.raise_for_status()
            data = resp.json()
            return [item["embedding"] for item in data["data"]]


def get_embedding_adapter() -> EmbeddingAdapter:
    if settings.openai_api_key:
        return OpenAIEmbeddingAdapter(
            api_key=settings.openai_api_key,
            dimension=settings.embedding_dimension,
        )
    return DeterministicMockEmbeddingAdapter(dimension=settings.embedding_dimension)
