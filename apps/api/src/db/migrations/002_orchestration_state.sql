-- Orchestration state machine & idempotent tool execution extensions
ALTER TABLE executions
  DROP CONSTRAINT IF EXISTS executions_status_check;

ALTER TABLE executions
  ADD CONSTRAINT executions_status_check
  CHECK (status IN ('queued', 'running', 'awaiting_approval', 'waiting_approval', 'completed', 'failed', 'cancelled', 'timed_out'));

ALTER TABLE executions
  ADD COLUMN IF NOT EXISTS max_steps INT NOT NULL DEFAULT 10,
  ADD COLUMN IF NOT EXISTS max_tokens INT NOT NULL DEFAULT 50000,
  ADD COLUMN IF NOT EXISTS max_cost_usd NUMERIC(12, 6) NOT NULL DEFAULT 1.000000;

ALTER TABLE execution_steps
  ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_execution_steps_idempotency
  ON execution_steps(tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
