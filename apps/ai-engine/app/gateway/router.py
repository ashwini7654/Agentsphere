from fastapi import APIRouter
from fastapi.responses import StreamingResponse

from app.gateway.models import ChatRequest, ChatResponse, ProviderStatus
from app.gateway.service import gateway_service

router = APIRouter(prefix="/gateway", tags=["gateway"])


@router.get("/health")
async def gateway_health() -> dict[str, str]:
    return {"service": "agentsphere-model-gateway", "status": "ok"}


@router.get("/providers/status", response_model=list[ProviderStatus])
async def providers_status() -> list[ProviderStatus]:
    return gateway_service.provider_statuses()


@router.post("/chat", response_model=ChatResponse)
async def chat_completion(req: ChatRequest) -> ChatResponse:
    return await gateway_service.chat(req)


@router.post("/chat/stream")
async def chat_stream(req: ChatRequest) -> StreamingResponse:
    return StreamingResponse(
        gateway_service.stream_sse(req),
        media_type="text/event-stream",
    )
