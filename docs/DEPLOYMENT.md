# AgentSphere Production Deployment Guide

## 1. Secret Management
- Never commit `.env` files or raw credentials. Use a secret manager (AWS Secrets Manager, GCP Secret Manager, or Vault) to inject environment variables at runtime:
  - `DATABASE_URL` (TLS-enabled PostgreSQL + `pgvector` connection string)
  - `JWT_SECRET` (minimum 32 random bytes)
  - `ENCRYPTION_MASTER_KEY` (64-character hex string for AES-256-GCM secret vault)
  - `TOOL_WEBHOOK_SECRET` (HMAC-SHA256 signing key for outbound tool webhooks)
  - `OPENAI_API_KEY` / `GEMINI_API_KEY` (optional provider keys)
- Rotate `JWT_SECRET` and `TOOL_WEBHOOK_SECRET` quarterly and revoke compromised scoped API keys via `POST /api/v1/api-keys/:id/revoke`.

## 2. DNS & HTTPS Reverse Proxy (Caddy Example)
Terminate TLS at the edge reverse proxy and forward traffic to internal container ports:

```caddyfile
app.agentsphere.example.com {
  reverse_proxy web:3000
}

api.agentsphere.example.com {
  reverse_proxy api:4000
}
```

Ensure `CORS_ORIGIN` on `apps/api` matches `https://app.agentsphere.example.com` exactly.

## 3. Multi-Tenant Isolation & Security Controls
- Every tenant-scoped SQL query and `pgvector` similarity search (`searchTenantVectors`) binds `tenant_id` from the verified auth context (`req.auth.tenantId`), never from client-supplied body/query parameters.
- All tool calls pass `verifyToolAllowed(db, tenantId, agentId, toolId)` and are deduplicated via `idempotency_key`.
- Prometheus metrics are exposed at `GET /metrics` and structured JSON logs include `requestId` on every request.

## 4. Usage Quotas & Cost Controls
- `subscription_plans` defines `monthly_token_quota` and `monthly_execution_quota` per tier (`Starter`, `Growth`, `Enterprise`).
- `startOrchestratedExecution` checks `token_usage_ledger` before starting runs (returning `429 QUOTA_EXCEEDED` when exhausted) and enforces per-execution `max_steps`, `max_tokens`, `max_cost_usd`, and `timeout_ms`.
- Schedule `scripts/backup-db.sh` daily via cron or Kubernetes CronJob and test `scripts/restore-db.sh` against staging weekly.
