# AgentSphere Architecture

High-level service boundaries:

- `apps/web`: Next.js App Router frontend
- `apps/api`: Node.js + Express backend API
- `apps/ai-engine`: Python 3 + FastAPI AI orchestration engine
- `packages/shared`: Shared TypeScript types and constants
