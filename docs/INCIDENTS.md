# Incident Simulation & Root Cause Analysis (RCA) Playbooks

## 1. Token-Cost Spike
- **Reproduction**: Submit high-volume execution requests with large context payloads or unthrottled retries.
- **Log & DB Inspection**:
  ```sql
  SELECT tenant_id, model, SUM(total_tokens) AS tokens, SUM(cost_usd) AS cost
  FROM token_usage_ledger
  WHERE recorded_at > NOW() - INTERVAL '1 hour'
  GROUP BY tenant_id, model
  ORDER BY cost DESC;
  ```
- **Root Cause**: Missing per-execution `max_tokens`/`max_cost_usd` cap or misconfigured retry loop.
- **Mitigation & Fix**: Enforce `maxTokens` and `maxCostUsd` in `apps/api/src/orchestration/engine.ts` and verify tenant quota checks return `429 QUOTA_EXCEEDED`.
- **Regression Test**: `tests/reliability/reliability.test.ts` (Test 7: quota exceeded rejection).
- **Prevention**: Alert on `agentsphere_http_requests_total` anomalies and configure hard monthly quotas in `subscription_plans`.

## 2. Runaway Agent Loop
- **Reproduction**: Trigger an execution with a multi-step plan exceeding `agent.max_steps`.
- **Log & DB Inspection**:
  ```sql
  SELECT id, status, max_steps, total_latency_ms
  FROM executions
  WHERE status IN ('running', 'failed')
  ORDER BY started_at DESC LIMIT 20;
  ```
- **Root Cause**: Agent reasoning loop without a bounded step counter or execution timeout.
- **Mitigation & Fix**: `startOrchestratedExecution` tracks `stepOrder >= maxSteps` and `Date.now() - startedAt > timeoutMs`, halting execution cleanly. Operators can also cancel via `POST /api/v1/executions/:id/cancel`.
- **Regression Test**: `tests/reliability/reliability.test.ts` (Test 6: `max_steps` stop).
- **Prevention**: Cap `maxSteps` at `<= 50` in Zod schemas and require HITL approval for recursive tool workflows.

## 3. Primary LLM Provider Outage
- **Reproduction**: Block or return `503` / timeout from the primary model provider endpoint.
- **Log & DB Inspection**: Filter structured JSON logs by `requestId` and inspect `GET /gateway/providers/status` on `apps/ai-engine`.
- **Root Cause**: Upstream provider latency spike or 5xx outage.
- **Mitigation & Fix**: `ModelGatewayService` retries with exponential backoff and automatically fails over to `secondary` (`fallback_used: true`); `callAiEngineChat` also falls back gracefully if `apps/ai-engine` is unreachable.
- **Regression Test**: `apps/ai-engine/tests/test_ai_engine.py::test_gateway_retry_and_fallback_on_timeout_or_5xx` and `tests/reliability/reliability.test.ts` (Test 5).
- **Prevention**: Maintain secondary provider credentials in env and monitor `/gateway/providers/status`.

## 4. Cross-Tenant Retrieval Leak Attempt
- **Reproduction**: Authenticate as Tenant B and pass Tenant A's `x-tenant-id` header or resource ID.
- **Log & DB Inspection**:
  ```sql
  SELECT actor_user_id, tenant_id, action, resource_id, request_id
  FROM audit_logs
  WHERE created_at > NOW() - INTERVAL '24 hours'
  ORDER BY created_at DESC;
  ```
- **Root Cause**: Trusting client-supplied `tenantId` or omitting `WHERE tenant_id = $1` on vector/SQL queries.
- **Mitigation & Fix**: `createAuthMiddleware` validates membership against `x-tenant-id` (403 on mismatch) and `searchTenantVectors` strictly binds `tenant_id` from `req.auth.tenantId`.
- **Regression Test**: `tests/reliability/reliability.test.ts` (Test 1 & 2) and `apps/api/src/tests/security.test.ts`.
- **Prevention**: Enforce `tenant_id` indexes and integration tests for every new endpoint.

## 5. Incorrect or Duplicate Tool Execution
- **Reproduction**: Retry the same `POST /api/v1/executions` payload with an identical `idempotencyKey`, or invoke an unpermitted `toolId`.
- **Log & DB Inspection**:
  ```sql
  SELECT id, execution_id, tool_call, idempotency_key, status
  FROM execution_steps
  WHERE tenant_id = '<tenant-uuid>'
  ORDER BY created_at DESC LIMIT 25;
  ```
- **Root Cause**: Network retries re-triggering side-effecting webhooks or missing `agent_tool_permissions` check.
- **Mitigation & Fix**: `executeExternalTool` verifies `verifyToolAllowed` (403 `TOOL_NOT_ALLOWED` if unauthorized) and checks `(tenant_id, idempotency_key)` before executing, returning the cached output on duplicates.
- **Regression Test**: `tests/reliability/reliability.test.ts` (Test 3 & 8) and `apps/api/src/tests/orchestration.test.ts`.
- **Prevention**: Require `idempotencyKey` on all external webhook tool steps and enable HITL approvals for high-risk mutations.
