import type { DbExecutor } from "../db/pool";
import { callAiEngineChat } from "../integrations/ai-engine-client";
import { executeExternalTool } from "../integrations/external-tool";
import { searchTenantVectors } from "../integrations/vector-search";
import { AppError } from "../lib/errors";
import { redactSensitiveData } from "../lib/guardrails";

export type ExecutionState =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled"
  | "timed_out";

export interface PlannedStep {
  type: "LLM" | "Tool" | "Retrieval";
  name: string;
  toolId?: string;
  idempotencyKey?: string;
  requiresApproval?: boolean;
  payload?: Record<string, unknown>;
}

export interface StartExecutionParams {
  tenantId: string;
  userId: string;
  agentId: string;
  workflowId?: string;
  input: string;
  toolId?: string;
  idempotencyKey?: string;
  requiresApproval?: boolean;
  plannedSteps?: PlannedStep[];
  maxSteps?: number;
  maxTokens?: number;
  maxCostUsd?: number;
  timeoutMs?: number;
  queryEmbedding?: number[];
  requestId?: string;
}

export async function startOrchestratedExecution(
  db: DbExecutor,
  params: StartExecutionParams
) {
  const startedAt = Date.now();
  const safeInput = redactSensitiveData(params.input);

  return db.withTransaction(async (tx) => {
    const agentRes = await tx.query<{
      id: string;
      name: string;
      model: string;
      system_prompt: string;
      temperature: number;
      max_steps: number;
    }>(
      `SELECT id, name, model, system_prompt, temperature, max_steps
       FROM agents
       WHERE id = $1 AND tenant_id = $2`,
      [params.agentId, params.tenantId]
    );

    if (agentRes.rows.length === 0) {
      throw new AppError(404, "AGENT_NOT_FOUND", "Agent not found.");
    }
    const agent = agentRes.rows[0];

    const quotaRes = await tx.query<{
      tokens_used: string;
      monthly_token_quota: string;
    }>(
      `SELECT COALESCE(SUM(l.total_tokens), 0) AS tokens_used,
              COALESCE(MAX(sp.monthly_token_quota), 5000000) AS monthly_token_quota
       FROM tenants t
       LEFT JOIN subscription_plans sp ON sp.name = t.plan
       LEFT JOIN token_usage_ledger l ON l.tenant_id = t.id
       WHERE t.id = $1`,
      [params.tenantId]
    );

    const used = Number(quotaRes.rows[0]?.tokens_used ?? 0);
    const quotaLimit = Number(quotaRes.rows[0]?.monthly_token_quota ?? 5000000);
    if (used >= quotaLimit) {
      throw new AppError(
        429,
        "QUOTA_EXCEEDED",
        "Monthly token quota exceeded for tenant."
      );
    }

    const maxSteps = params.maxSteps ?? agent.max_steps ?? 10;
    const maxTokens = params.maxTokens ?? 50000;
    const maxCostUsd = params.maxCostUsd ?? 1.0;
    const timeoutMs = params.timeoutMs ?? 30_000;

    // 1. Persist initial queued execution
    const execRes = await tx.query<{ id: string; started_at: string }>(
      `INSERT INTO executions (tenant_id, agent_id, workflow_id, status, max_steps, max_tokens, max_cost_usd)
       VALUES ($1, $2, $3, 'queued', $4, $5, $6)
       RETURNING id, started_at`,
      [
        params.tenantId,
        params.agentId,
        params.workflowId ?? null,
        maxSteps,
        maxTokens,
        maxCostUsd,
      ]
    );
    const executionId = execRes.rows[0].id;

    // 2. Transition to running
    await tx.query(
      `UPDATE executions SET status = 'running' WHERE id = $1 AND tenant_id = $2`,
      [executionId, params.tenantId]
    );

    // Build step plan
    const plan: PlannedStep[] =
      params.plannedSteps && params.plannedSteps.length > 0
        ? params.plannedSteps
        : [
            ...(params.queryEmbedding
              ? [{ type: "Retrieval" as const, name: "Tenant Knowledge Retrieval" }]
              : []),
            ...(params.toolId
              ? [
                  {
                    type: "Tool" as const,
                    name: "Authorized Tool Call",
                    toolId: params.toolId,
                    idempotencyKey:
                      params.idempotencyKey ?? `${executionId}:tool:1`,
                    requiresApproval: params.requiresApproval,
                  },
                ]
              : []),
            {
              type: "LLM" as const,
              name: "Agent Reasoning",
              requiresApproval: !params.toolId && params.requiresApproval,
            },
          ];

    let stepOrder = 0;
    let totalTokens = 0;
    let totalCostUsd = 0;
    let finalStatus: ExecutionState = "completed";
    let approvalId: string | null = null;

    for (const step of plan) {
      if (Date.now() - startedAt > timeoutMs) {
        finalStatus = "timed_out";
        break;
      }

      if (stepOrder >= maxSteps) {
        finalStatus = "failed";
        break;
      }

      stepOrder += 1;

      // HITL Approval Gate
      if (step.requiresApproval) {
        finalStatus = "awaiting_approval";
        await tx.query(
          `INSERT INTO execution_steps
             (tenant_id, execution_id, step_order, step_name, step_type, input_payload, output_payload, latency_ms, tokens, cost_usd, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'Paused awaiting human approval', 0, 0, 0, 'waiting_approval')`,
          [params.tenantId, executionId, stepOrder, step.name, step.type, safeInput]
        );

        const approvalRes = await tx.query<{ id: string }>(
          `INSERT INTO approval_events
             (tenant_id, execution_id, agent_name, action_summary, requested_by, risk_level, status)
           VALUES ($1, $2, $3, $4, $5, 'high', 'pending')
           RETURNING id`,
          [
            params.tenantId,
            executionId,
            agent.name,
            `Approval required for step: ${step.name}`,
            params.userId,
          ]
        );
        approvalId = approvalRes.rows[0].id;
        break;
      }

      if (step.type === "Retrieval") {
        const t0 = Date.now();
        const hits = params.queryEmbedding
          ? await searchTenantVectors(tx, params.tenantId, params.queryEmbedding, 3)
          : [];
        const latencyMs = Date.now() - t0;
        await tx.query(
          `INSERT INTO execution_steps
             (tenant_id, execution_id, step_order, step_name, step_type, input_payload, output_payload, latency_ms, tokens, cost_usd, status)
           VALUES ($1, $2, $3, $4, 'Retrieval', $5, $6, $7, 0, 0, 'success')`,
          [
            params.tenantId,
            executionId,
            stepOrder,
            step.name,
            safeInput,
            JSON.stringify({ hitCount: hits.length }),
            latencyMs,
          ]
        );
      } else if (step.type === "Tool" && step.toolId) {
        const idemKey = step.idempotencyKey ?? `${executionId}:tool:${stepOrder}`;
        const toolResult = await executeExternalTool(tx, {
          tenantId: params.tenantId,
          agentId: params.agentId,
          toolId: step.toolId,
          idempotencyKey: idemKey,
          payload: step.payload ?? { input: safeInput },
        });

        await tx.query(
          `INSERT INTO execution_steps
             (tenant_id, execution_id, step_order, step_name, step_type, input_payload, tool_call, output_payload, latency_ms, tokens, cost_usd, status, idempotency_key)
           VALUES ($1, $2, $3, $4, 'Tool', $5, $6, $7, $8, 0, 0, 'success', $9)`,
          [
            params.tenantId,
            executionId,
            stepOrder,
            step.name,
            safeInput,
            step.toolId,
            toolResult.output,
            toolResult.latencyMs,
            toolResult.deduplicated ? null : idemKey,
          ]
        );
      } else {
        const t0 = Date.now();
        const llmResult = await callAiEngineChat({
          tenantId: params.tenantId,
          model: agent.model,
          temperature: Number(agent.temperature),
          messages: [
            { role: "system", content: agent.system_prompt },
            { role: "user", content: safeInput },
          ],
        });
        const latencyMs = Date.now() - t0;
        const safeOutput = redactSensitiveData(llmResult.content);

        totalTokens += llmResult.totalTokens;
        totalCostUsd += llmResult.costUsd;

        if (totalTokens > maxTokens || totalCostUsd > maxCostUsd) {
          finalStatus = "failed";
          await tx.query(
            `INSERT INTO execution_steps
               (tenant_id, execution_id, step_order, step_name, step_type, input_payload, output_payload, latency_ms, tokens, cost_usd, status)
             VALUES ($1, $2, $3, $4, 'LLM', $5, 'Execution budget exceeded', $6, $7, $8, 'failed')`,
            [
              params.tenantId,
              executionId,
              stepOrder,
              step.name,
              safeInput,
              latencyMs,
              llmResult.totalTokens,
              llmResult.costUsd,
            ]
          );
          break;
        }

        await tx.query(
          `INSERT INTO execution_steps
             (tenant_id, execution_id, step_order, step_name, step_type, input_payload, output_payload, latency_ms, tokens, cost_usd, status)
           VALUES ($1, $2, $3, $4, 'LLM', $5, $6, $7, $8, $9, 'success')`,
          [
            params.tenantId,
            executionId,
            stepOrder,
            step.name,
            safeInput,
            safeOutput,
            latencyMs,
            llmResult.totalTokens,
            llmResult.costUsd,
          ]
        );

        await tx.query(
          `INSERT INTO token_usage_ledger
             (tenant_id, execution_id, model, prompt_tokens, completion_tokens, total_tokens, cost_usd)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [
            params.tenantId,
            executionId,
            agent.model,
            llmResult.promptTokens,
            llmResult.completionTokens,
            llmResult.totalTokens,
            llmResult.costUsd,
          ]
        );
      }
    }

    const totalLatencyMs = Date.now() - startedAt;
    await tx.query(
      `UPDATE executions
       SET status = $3,
           total_latency_ms = $4,
           total_tokens = $5,
           total_cost_usd = $6,
           completed_at = CASE WHEN $3 IN ('completed', 'failed', 'cancelled', 'timed_out') THEN NOW() ELSE NULL END
       WHERE id = $1 AND tenant_id = $2`,
      [
        executionId,
        params.tenantId,
        finalStatus,
        totalLatencyMs,
        totalTokens,
        totalCostUsd,
      ]
    );

    await tx.query(
      `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, metadata, request_id)
       VALUES ($1, $2, 'execution.start', 'execution', $3, $4::jsonb, $5)`,
      [
        params.tenantId,
        params.userId,
        executionId,
        JSON.stringify({ status: finalStatus, stepsExecuted: stepOrder }),
        params.requestId ?? null,
      ]
    );

    return {
      id: executionId,
      tenant_id: params.tenantId,
      agent_id: params.agentId,
      status: finalStatus,
      total_latency_ms: totalLatencyMs,
      total_tokens: totalTokens,
      total_cost_usd: totalCostUsd,
      steps_executed: stepOrder,
      approval_id: approvalId,
      started_at: execRes.rows[0].started_at,
    };
  });
}

export async function resumeExecutionAfterApproval(
  db: DbExecutor,
  params: {
    tenantId: string;
    approvalId: string;
    reviewerId: string;
    decision: "approved" | "rejected";
    reason?: string;
    requestId?: string;
  }
) {
  return db.withTransaction(async (tx) => {
    const approvalRes = await tx.query<{
      id: string;
      execution_id: string;
      status: string;
    }>(
      `SELECT id, execution_id, status
       FROM approval_events
       WHERE id = $1 AND tenant_id = $2`,
      [params.approvalId, params.tenantId]
    );

    if (approvalRes.rows.length === 0) {
      throw new AppError(404, "APPROVAL_NOT_FOUND", "Approval request not found.");
    }
    if (approvalRes.rows[0].status !== "pending") {
      throw new AppError(
        409,
        "ALREADY_DECIDED",
        "Approval request has already been resolved."
      );
    }

    const decided = await tx.query(
      `UPDATE approval_events
       SET status = $3, reason = $4, reviewed_by = $5, decided_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING id, execution_id, status, reason, decided_at`,
      [
        params.approvalId,
        params.tenantId,
        params.decision,
        params.reason ?? null,
        params.reviewerId,
      ]
    );

    const nextExecStatus =
      params.decision === "approved" ? "completed" : "failed";

    await tx.query(
      `UPDATE executions SET status = $3, completed_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [approvalRes.rows[0].execution_id, params.tenantId, nextExecStatus]
    );

    await tx.query(
      `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, metadata, request_id)
       VALUES ($1, $2, 'approval.decision', 'approval_event', $3, $4::jsonb, $5)`,
      [
        params.tenantId,
        params.reviewerId,
        params.approvalId,
        JSON.stringify({ decision: params.decision, nextExecStatus }),
        params.requestId ?? null,
      ]
    );

    return {
      ...decided.rows[0],
      execution_status: nextExecStatus,
    };
  });
}

export async function cancelOrchestratedExecution(
  db: DbExecutor,
  tenantId: string,
  executionId: string,
  userId: string,
  requestId?: string
) {
  return db.withTransaction(async (tx) => {
    const execRes = await tx.query<{ id: string; status: string }>(
      `SELECT id, status FROM executions WHERE id = $1 AND tenant_id = $2`,
      [executionId, tenantId]
    );

    if (execRes.rows.length === 0) {
      throw new AppError(
        404,
        "EXECUTION_NOT_FOUND",
        "Execution trace not found."
      );
    }

    const current = execRes.rows[0].status;
    if (["completed", "failed", "cancelled", "timed_out"].includes(current)) {
      throw new AppError(
        409,
        "EXECUTION_ALREADY_TERMINAL",
        `Cannot cancel execution in '${current}' state.`
      );
    }

    const updated = await tx.query(
      `UPDATE executions
       SET status = 'cancelled', completed_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING id, status, completed_at`,
      [executionId, tenantId]
    );

    await tx.query(
      `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, request_id)
       VALUES ($1, $2, 'execution.cancel', 'execution', $3, $4)`,
      [tenantId, userId, executionId, requestId ?? null]
    );

    return updated.rows[0];
  });
}
