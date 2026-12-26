# AgentSphere

AgentSphere is a multi-tenant AI agent orchestration, governance, and observability platform built with Next.js App Router, Express + TypeScript, PostgreSQL + `pgvector`, and Python FastAPI.

## Prerequisites
- **Node.js** `>= 20.0.0` and **npm** `>= 10.0.0`
- **Python** `>= 3.11`
- **Docker & Docker Compose** (optional, for full containerized stack)
- **PostgreSQL 16 + pgvector** (if running without Docker)

## Repository Structure

```text
agentsphere/
├── apps/
│   ├── web/            # Next.js App Router + TypeScript + Tailwind CSS console
│   ├── api/            # Express + TypeScript /api/v1 control plane & orchestrator
│   └── ai-engine/      # Python 3 + FastAPI document ingestion & model gateway
├── packages/
│   └── shared/         # Shared TypeScript types, RBAC roles, and constants
├── governance/         # Versioned prompt registry & tool JSON schemas
├── evals/              # Golden prompt regression dataset & eval runner
├── infra/              # Multi-stage Dockerfiles, docker-compose.yml, .env.example
├── docs/               # OpenAPI 3.1 spec, Postman collection, architecture, deployment & incident playbooks
├── scripts/            # PostgreSQL backup & restore verification scripts
└── tests/              # Cross-service reliability & safety test suite
```

## Quickstart (Docker Compose)

1. Copy `infra/.env.example` to `infra/.env` and set strong local/production secrets.
2. Start the full stack (`postgres`, `redis`, `ai-engine`, `api`, `web`):
   ```bash
   docker compose -f infra/docker-compose.yml --env-file infra/.env up --build
   ```

## Local Development Setup

1. Install JS/TS workspace dependencies:
   ```bash
   npm install
   ```
2. Install Python dependencies for `apps/ai-engine`:
   ```bash
   pip install -r apps/ai-engine/requirements.txt pytest
   ```
3. Run PostgreSQL migrations & seed data:
   ```bash
   npm run db:migrate --workspace=apps/api
   npm run db:seed --workspace=apps/api
   ```
4. Start services:
   - Web Console: `npm run dev:web` (`http://localhost:3000`)
   - Control API: `npm run dev:api` (`http://localhost:4000`)
   - AI Engine: `npm run dev:ai` (`http://localhost:8000`)

## Testing & Evaluations

- **Web & API Typecheck, Unit/Integration Tests & Builds**:
  ```bash
  npm run typecheck
  npm run test
  npm run build
  ```
- **Safety & Reliability Suite**:
  ```bash
  npm run test:reliability
  ```
- **AI Engine Pytest & Throughput Benchmark**:
  ```bash
  cd apps/ai-engine && python -m pytest -v && python -m scripts.benchmark_pipeline
  ```
- **Prompt & Schema Governance Evals**:
  ```bash
  npm run evals
  ```

## Documentation & Playbooks
- OpenAPI 3.1 Spec: [docs/openapi.yaml](docs/openapi.yaml)
- Postman Collection: [docs/agentsphere.postman_collection.json](docs/agentsphere.postman_collection.json)
- Architecture & Mermaid Diagrams: [docs/architecture.md](docs/architecture.md)
- Production Deployment Guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)
- Incident Simulation & RCA Playbooks: [docs/INCIDENTS.md](docs/INCIDENTS.md)

## Known Limitations & Local Defaults
- When `OPENAI_API_KEY` or `GEMINI_API_KEY` are unset, `apps/ai-engine` uses deterministic mock LLM and 1536-dim embedding adapters for offline/CI execution.
- Automated API & reliability test suites use an in-memory `DbExecutor` test double so tests run without requiring a live PostgreSQL instance; live SQL migrations (`001_initial_schema.sql`, `002_orchestration_state.sql`) target PostgreSQL 16 + `pgvector`.
