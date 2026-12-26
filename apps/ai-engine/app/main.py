from fastapi import FastAPI

app = FastAPI(title="AgentSphere AI Engine", version="0.1.0")


@app.get("/health")
async def health_check() -> dict[str, str]:
    """Return service health status."""
    return {"service": "agentsphere-ai-engine", "status": "ok"}
