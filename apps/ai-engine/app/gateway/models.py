from pydantic import BaseModel, Field


class ChatMessage(BaseModel):
    role: str = Field(pattern="^(system|user|assistant)$")
    content: str = Field(min_length=1)


class ChatRequest(BaseModel):
    tenant_id: str = Field(min_length=1)
    model: str = Field(default="gpt-4o-mini")
    messages: list[ChatMessage] = Field(min_length=1)
    temperature: float = Field(default=0.3, ge=0.0, le=2.0)
    max_tokens: int = Field(default=512, ge=1, le=8192)
    timeout_seconds: float | None = Field(default=None, gt=0.0, le=120.0)


class TokenUsage(BaseModel):
    prompt_tokens: int
    completion_tokens: int
    total_tokens: int
    cost_usd: float


class ChatResponse(BaseModel):
    provider: str
    model: str
    content: str
    fallback_used: bool = False
    attempts: int = 1
    usage: TokenUsage


class ProviderStatus(BaseModel):
    name: str
    healthy: bool
    configured: bool
    mode: str
