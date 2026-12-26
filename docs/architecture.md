# AgentSphere Architecture

## 1. System Architecture

```mermaid
flowchart LR
  Web["apps/web (Next.js App Router)"] -->|"/api/v1/* (JWT / x-api-key)"| API["apps/api (Express + TypeScript)"]
  API -->|"SQL + pgvector"| PG["PostgreSQL 16 + pgvector"]
  API -->|"Quotas / Cache"| Redis["Redis 7"]
  API -->|"/gateway/* & /pipeline/*"| AI["apps/ai-engine (FastAPI)"]
  AI -->|"Primary / Fallback"| LLM["External LLM Providers"]
  API -->|"HMAC-Signed Webhook"| Tools["External Tools"]
```

## 2. Database Entity-Relationship Schema

```mermaid
erDiagram
  tenants ||--o{ memberships : has
  users ||--o{ memberships : belongs_to
  tenants ||--o{ agents : owns
  tenants ||--o{ api_keys : issues
  tenants ||--o{ encrypted_secrets : stores
  tenants ||--o{ tool_definitions : registers
  agents ||--o{ agent_tool_permissions : granted
  tool_definitions ||--o{ agent_tool_permissions : scoped_to
  tenants ||--o{ knowledge_documents : ingests
  knowledge_documents ||--o{ document_chunks : splits_into
  tenants ||--o{ executions : runs
  executions ||--o{ execution_steps : records
  executions ||--o{ approval_events : pauses_for
  tenants ||--o{ token_usage_ledger : meters
```

## 3. Orchestrated Execution & HITL Data Flow

```mermaid
sequenceDiagram
  participant User as Operator / Client
  participant API as Express Orchestrator
  participant DB as PostgreSQL
  participant AI as FastAPI AI Engine

  User->>API: POST /api/v1/executions
  API->>API: Prompt-Injection Guard & Quota Check
  API->>DB: Insert execution (queued -> running)
  alt Requires Human Approval
    API->>DB: Set awaiting_approval + insert approval_events
    API-->>User: 201 { status: "awaiting_approval", approval_id }
    User->>API: POST /api/v1/approvals/:id/decision
    API->>DB: Update approval_events & execution status
  else Automated Step
    API->>AI: POST /gateway/chat (with timeout & fallback)
    AI-->>API: Completion + token/cost usage
    API->>DB: Persist execution_steps + token_usage_ledger
    API-->>User: 201 { status: "completed", total_tokens, total_cost_usd }
  end
```
