# AgentSphere

AgentSphere is a modular multi-service platform for building, orchestrating, and evaluating autonomous AI agent workflows.

## Repository Structure

```text
agentsphere/
├── apps/
│   ├── web/            # Next.js (App Router, TypeScript, Tailwind CSS) frontend
│   ├── api/            # Node.js + Express + TypeScript backend API
│   └── ai-engine/      # Python 3 + FastAPI AI orchestration engine
├── packages/
│   └── shared/         # Shared TypeScript types, interfaces, and constants
├── infra/              # Dockerfiles, Docker Compose, and deployment configs
├── docs/               # OpenAPI specifications and architecture documentation
├── tests/              # Integration and reliability test suites
├── .env.example        # Environment variable template
├── .gitignore          # Git ignore rules
├── package.json        # Root workspace configuration and scripts
└── README.md           # Project overview
```

## Getting Started

1. Copy `.env.example` to `.env` and fill in local configuration values.
2. Install JavaScript/TypeScript workspace dependencies:
   ```bash
   npm install
   ```
3. Set up the Python virtual environment for `apps/ai-engine`:
   ```bash
   cd apps/ai-engine
   python -m venv .venv
   ```
4. Start individual services during development:
   - Web: `npm run dev:web`
   - API: `npm run dev:api`
   - AI Engine: `npm run dev:ai`
