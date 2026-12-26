import asyncio
import json
from typing import AsyncIterator

from fastapi import HTTPException, status

from app.config import settings
from app.gateway.models import ChatRequest, ChatResponse, ProviderStatus
from app.gateway.providers import (
    DeterministicMockProvider,
    ModelProvider,
    OpenAICompatibleProvider,
    ProviderError,
    build_usage,
)


class ModelGatewayService:
    def __init__(
        self,
        primary: ModelProvider | None = None,
        secondary: ModelProvider | None = None,
        max_retries: int | None = None,
        retry_base_delay: float | None = None,
        default_timeout: float | None = None,
    ) -> None:
        if primary is not None:
            self.primary = primary
        elif settings.openai_api_key:
            self.primary = OpenAICompatibleProvider(
                name="openai",
                api_key=settings.openai_api_key,
            )
        else:
            self.primary = DeterministicMockProvider(name="mock-primary")

        if secondary is not None:
            self.secondary = secondary
        elif settings.gemini_api_key:
            self.secondary = OpenAICompatibleProvider(
                name="gemini-compat",
                api_key=settings.gemini_api_key,
                base_url="https://generativelanguage.googleapis.com/v1beta/openai",
            )
        else:
            self.secondary = DeterministicMockProvider(name="mock-secondary")

        self.max_retries = (
            max_retries if max_retries is not None else settings.gateway_max_retries
        )
        self.retry_base_delay = (
            retry_base_delay
            if retry_base_delay is not None
            else settings.gateway_retry_base_delay
        )
        self.default_timeout = (
            default_timeout
            if default_timeout is not None
            else settings.gateway_timeout_seconds
        )

    async def _run_with_retries(
        self, provider: ModelProvider, req: ChatRequest
    ) -> tuple[str, int]:
        timeout = req.timeout_seconds or self.default_timeout
        attempts = 0
        last_err: Exception | None = None

        for attempt in range(self.max_retries + 1):
            attempts += 1
            try:
                content, usage = await asyncio.wait_for(
                    provider.complete(req), timeout=timeout
                )
                return content, attempts
            except (asyncio.TimeoutError, ProviderError) as err:
                last_err = err
                if attempt < self.max_retries:
                    await asyncio.sleep(self.retry_base_delay * (2**attempt))

        raise last_err or ProviderError("Provider failed after retries")

    async def chat(self, req: ChatRequest) -> ChatResponse:
        prompt_text = "\n".join(m.content for m in req.messages)
        try:
            content, attempts = await self._run_with_retries(self.primary, req)
            usage = build_usage(req.model, prompt_text, content)
            return ChatResponse(
                provider=self.primary.name,
                model=req.model,
                content=content,
                fallback_used=False,
                attempts=attempts,
                usage=usage,
            )
        except (asyncio.TimeoutError, ProviderError):
            try:
                content, sec_attempts = await self._run_with_retries(
                    self.secondary, req
                )
                usage = build_usage(req.model, prompt_text, content)
                return ChatResponse(
                    provider=self.secondary.name,
                    model=req.model,
                    content=content,
                    fallback_used=True,
                    attempts=self.max_retries + 1 + sec_attempts,
                    usage=usage,
                )
            except Exception as err:
                raise HTTPException(
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                    detail="All configured model providers failed or timed out.",
                ) from err

    async def stream_sse(self, req: ChatRequest) -> AsyncIterator[str]:
        prompt_text = "\n".join(m.content for m in req.messages)
        collected: list[str] = []

        provider = self.primary
        fallback_used = False
        try:
            async for chunk in provider.stream(req):
                collected.append(chunk)
                payload = json.dumps({"delta": chunk, "provider": provider.name})
                yield f"event: token\ndata: {payload}\n\n"
        except (asyncio.TimeoutError, ProviderError):
            provider = self.secondary
            fallback_used = True
            async for chunk in provider.stream(req):
                collected.append(chunk)
                payload = json.dumps({"delta": chunk, "provider": provider.name})
                yield f"event: token\ndata: {payload}\n\n"

        full_text = "".join(collected).strip()
        usage = build_usage(req.model, prompt_text, full_text)
        done_payload = json.dumps(
            {
                "provider": provider.name,
                "fallback_used": fallback_used,
                "usage": usage.model_dump(),
            }
        )
        yield f"event: done\ndata: {done_payload}\n\n"

    def provider_statuses(self) -> list[ProviderStatus]:
        return [
            ProviderStatus(
                name=self.primary.name,
                healthy=True,
                configured=self.primary.configured,
                mode=self.primary.mode,
            ),
            ProviderStatus(
                name=self.secondary.name,
                healthy=True,
                configured=self.secondary.configured,
                mode=self.secondary.mode,
            ),
        ]


gateway_service = ModelGatewayService()
