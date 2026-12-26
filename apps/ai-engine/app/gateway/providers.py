import math
from typing import AsyncIterator, Protocol

import httpx

from app.gateway.models import ChatRequest, TokenUsage

MODEL_PRICING_PER_1K: dict[str, tuple[float, float]] = {
    "gpt-4o": (0.005, 0.015),
    "gpt-4o-mini": (0.00015, 0.0006),
    "gemini-2.0-flash": (0.0001, 0.0004),
    "claude-3.5-sonnet": (0.003, 0.015),
}


def estimate_tokens(text: str) -> int:
    stripped = text.strip()
    if not stripped:
        return 0
    return max(1, math.ceil(len(stripped) / 4))


def calculate_cost_usd(
    model: str, prompt_tokens: int, completion_tokens: int
) -> float:
    in_rate, out_rate = MODEL_PRICING_PER_1K.get(model, (0.001, 0.002))
    cost = (prompt_tokens / 1000.0) * in_rate + (completion_tokens / 1000.0) * out_rate
    return round(cost, 6)


def build_usage(
    model: str, messages_text: str, completion_text: str
) -> TokenUsage:
    prompt_tokens = estimate_tokens(messages_text)
    completion_tokens = estimate_tokens(completion_text)
    return TokenUsage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=prompt_tokens + completion_tokens,
        cost_usd=calculate_cost_usd(model, prompt_tokens, completion_tokens),
    )


class ProviderError(Exception):
    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


class ModelProvider(Protocol):
    name: str
    configured: bool
    mode: str

    async def complete(self, req: ChatRequest) -> tuple[str, TokenUsage]:
        ...

    async def stream(self, req: ChatRequest) -> AsyncIterator[str]:
        ...


class DeterministicMockProvider:
    def __init__(self, name: str = "mock-primary") -> None:
        self.name = name
        self.configured = True
        self.mode = "mock"

    async def complete(self, req: ChatRequest) -> tuple[str, TokenUsage]:
        prompt_text = "\n".join(m.content for m in req.messages)
        last_user = next(
            (m.content for m in reversed(req.messages) if m.role == "user"),
            req.messages[-1].content,
        )
        completion = f"[{self.name}:{req.model}] Processed request: {last_user[:160]}"
        usage = build_usage(req.model, prompt_text, completion)
        return completion, usage

    async def stream(self, req: ChatRequest) -> AsyncIterator[str]:
        completion, _ = await self.complete(req)
        for token in completion.split(" "):
            yield token + " "


class OpenAICompatibleProvider:
    def __init__(
        self,
        name: str,
        api_key: str,
        base_url: str = "https://api.openai.com/v1",
    ) -> None:
        self.name = name
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.configured = True
        self.mode = "live"

    async def complete(self, req: ChatRequest) -> tuple[str, TokenUsage]:
        async with httpx.AsyncClient(timeout=req.timeout_seconds or 15.0) as client:
            resp = await client.post(
                f"{self.base_url}/chat/completions",
                headers={"Authorization": f"Bearer {self.api_key}"},
                json={
                    "model": req.model,
                    "messages": [m.model_dump() for m in req.messages],
                    "temperature": req.temperature,
                    "max_tokens": req.max_tokens,
                },
            )
            if resp.status_code >= 500:
                raise ProviderError(
                    f"Upstream provider returned {resp.status_code}",
                    status_code=resp.status_code,
                )
            resp.raise_for_status()
            data = resp.json()
            content = data["choices"][0]["message"]["content"]
            prompt_text = "\n".join(m.content for m in req.messages)
            usage = build_usage(req.model, prompt_text, content)
            return content, usage

    async def stream(self, req: ChatRequest) -> AsyncIterator[str]:
        completion, _ = await self.complete(req)
        for word in completion.split(" "):
            yield word + " "
