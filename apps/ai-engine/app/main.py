from fastapi import FastAPI

from app.gateway.router import router as gateway_router
from app.pipeline.router import router as pipeline_router

app = FastAPI(title="AgentSphere AI Engine", version="0.1.0")

app.include_router(pipeline_router)
app.include_router(gateway_router)


@app.get("/health")
async def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"service": "agentsphere-ai-engine", "status": "ok"}
