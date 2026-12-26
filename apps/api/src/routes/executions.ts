import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";
import { promptGuardMiddleware, redactSensitiveData } from "../lib/guardrails";
import { parsePagination, sendSuccess } from "../lib/response";
import { verifyToolAllowed } from "../lib/tool-guard";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole, requireScope } from "../middleware/auth";

const startExecutionSchema = z.object({
  agentId: z.string().uuid(),
  workflowId: z.string().uuid().optional(),
  toolId: z.string().uuid().optional(),
  input: z.string().trim().min(1),
});

export function createExecutionsRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const status = typeof req.query.status === "string" ? req.query.status : null;

      const result = await db.query(
        `SELECT e.id, e.tenant_id, e.agent_id, e.workflow_id, e.status,
                e.total_latency_ms, e.total_tokens, e.total_cost_usd, e.started_at
         FROM executions e
         WHERE e.tenant_id = $1 AND ($2::text IS NULL OR e.status = $2)
         ORDER BY e.started_at DESC
         LIMIT $3 OFFSET $4`,
        [req.auth!.tenantId, status, limit, offset]
      );
      sendSuccess(res, result.rows, { page, limit });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const execRes = await db.query(
        `SELECT id, tenant_id, agent_id, workflow_id, status, total_latency_ms, total_tokens, total_cost_usd, started_at
         FROM executions
         WHERE id = $1 AND tenant_id = $2`,
        [req.params.id, req.auth!.tenantId]
      );
      if (execRes.rows.length === 0) {
        throw new AppError(
          404,
          "EXECUTION_NOT_FOUND",
          "Execution trace not found."
        );
      }

      const stepsRes = await db.query(
        `SELECT id, step_order, step_name, step_type, input_payload, tool_call, output_payload, latency_ms, tokens, cost_usd, status
         FROM execution_steps
         WHERE execution_id = $1 AND tenant_id = $2
         ORDER BY step_order ASC`,
        [req.params.id, req.auth!.tenantId]
      );

      sendSuccess(res, { ...execRes.rows[0], steps: stepsRes.rows });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/",
    requireRole("org_owner", "ai_builder", "workflow_operator", "platform_admin"),
    requireScope("executions:run"),
    promptGuardMiddleware(["input"]),
    async (req, res, next) => {
      try {
        const body = validateBody(startExecutionSchema, req.body);
        const safeInput = redactSensitiveData(body.input);

        const created = await db.withTransaction(async (tx) => {
          const agentRes = await tx.query<{ id: string }>(
            `SELECT id FROM agents WHERE id = $1 AND tenant_id = $2`,
            [body.agentId, req.auth!.tenantId]
          );
          if (agentRes.rows.length === 0) {
            throw new AppError(404, "AGENT_NOT_FOUND", "Agent not found.");
          }

          if (body.toolId) {
            await verifyToolAllowed(
              tx,
              req.auth!.tenantId,
              body.agentId,
              body.toolId
            );
          }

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
            [req.auth!.tenantId]
          );

          const used = Number(quotaRes.rows[0]?.tokens_used ?? 0);
          const limit = Number(quotaRes.rows[0]?.monthly_token_quota ?? 5000000);
          if (used >= limit) {
            throw new AppError(
              429,
              "QUOTA_EXCEEDED",
              "Monthly token quota exceeded for tenant."
            );
          }

          const execRes = await tx.query<{ id: string }>(
            `INSERT INTO executions (tenant_id, agent_id, workflow_id, status)
             VALUES ($1, $2, $3, 'running')
             RETURNING id, tenant_id, agent_id, workflow_id, status, started_at`,
            [req.auth!.tenantId, body.agentId, body.workflowId ?? null]
          );

          await tx.query(
            `INSERT INTO execution_steps (tenant_id, execution_id, step_order, step_name, step_type, input_payload, status)
             VALUES ($1, $2, 1, 'Initialize Agent', 'LLM', $3, 'success')`,
            [req.auth!.tenantId, execRes.rows[0].id, safeInput]
          );

          return execRes.rows[0];
        });

        sendSuccess(res, created, {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
