import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { streamAiEngineChat } from "../integrations/ai-engine-client";
import { AppError } from "../lib/errors";
import { promptGuardMiddleware, redactSensitiveData } from "../lib/guardrails";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole, requireScope } from "../middleware/auth";
import {
  cancelOrchestratedExecution,
  startOrchestratedExecution,
} from "../orchestration/engine";

const plannedStepSchema = z.object({
  type: z.enum(["LLM", "Tool", "Retrieval"]),
  name: z.string().min(1),
  toolId: z.string().uuid().optional(),
  idempotencyKey: z.string().min(1).optional(),
  requiresApproval: z.boolean().optional(),
  payload: z.record(z.unknown()).optional(),
});

const startExecutionSchema = z.object({
  agentId: z.string().uuid(),
  workflowId: z.string().uuid().optional(),
  toolId: z.string().uuid().optional(),
  idempotencyKey: z.string().min(1).optional(),
  requiresApproval: z.boolean().optional(),
  plannedSteps: z.array(plannedStepSchema).optional(),
  maxSteps: z.number().int().min(1).max(50).optional(),
  maxTokens: z.number().int().min(1).optional(),
  maxCostUsd: z.number().positive().optional(),
  timeoutMs: z.number().int().min(50).max(120000).optional(),
  queryEmbedding: z.array(z.number()).optional(),
  input: z.string().trim().min(1),
});

const streamExecutionSchema = z.object({
  agentId: z.string().uuid(),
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
        `SELECT e.id, e.tenant_id, e.agent_id, COALESCE(a.name, 'Agent') AS agent_name,
                e.workflow_id, e.status, e.total_latency_ms, e.total_tokens, e.total_cost_usd, e.started_at
         FROM executions e
         LEFT JOIN agents a ON a.id = e.agent_id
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
        `SELECT e.id, e.tenant_id, e.agent_id, COALESCE(a.name, 'Agent') AS agent_name,
                e.workflow_id, e.status, e.total_latency_ms, e.total_tokens, e.total_cost_usd, e.started_at
         FROM executions e
         LEFT JOIN agents a ON a.id = e.agent_id
         WHERE e.id = $1 AND e.tenant_id = $2`,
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
        const result = await startOrchestratedExecution(db, {
          tenantId: req.auth!.tenantId,
          userId: req.auth!.userId,
          agentId: body.agentId,
          workflowId: body.workflowId,
          toolId: body.toolId,
          idempotencyKey: body.idempotencyKey,
          requiresApproval: body.requiresApproval,
          plannedSteps: body.plannedSteps,
          maxSteps: body.maxSteps,
          maxTokens: body.maxTokens,
          maxCostUsd: body.maxCostUsd,
          timeoutMs: body.timeoutMs,
          queryEmbedding: body.queryEmbedding,
          input: body.input,
          requestId: req.requestId,
        });

        sendSuccess(res, result, {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/stream",
    requireRole("org_owner", "ai_builder", "workflow_operator", "platform_admin"),
    requireScope("executions:run"),
    promptGuardMiddleware(["input"]),
    async (req, res, next) => {
      try {
        const body = validateBody(streamExecutionSchema, req.body);
        const agentRes = await db.query<{
          id: string;
          name: string;
          model: string;
          system_prompt: string;
          temperature: number;
        }>(
          `SELECT id, name, model, system_prompt, temperature
           FROM agents
           WHERE id = $1 AND tenant_id = $2`,
          [body.agentId, req.auth!.tenantId]
        );

        if (agentRes.rows.length === 0) {
          throw new AppError(404, "AGENT_NOT_FOUND", "Agent not found.");
        }

        const agent = agentRes.rows[0];
        res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
        res.setHeader("Cache-Control", "no-cache, no-transform");
        res.setHeader("Connection", "keep-alive");
        res.flushHeaders?.();

        const safeInput = redactSensitiveData(body.input);
        for await (const chunk of streamAiEngineChat({
          tenantId: req.auth!.tenantId,
          model: agent.model,
          temperature: Number(agent.temperature ?? 0.3),
          messages: [
            { role: "system", content: agent.system_prompt },
            { role: "user", content: safeInput },
          ],
        })) {
          if (chunk.type === "delta" && chunk.content) {
            res.write(
              `data: ${JSON.stringify({ type: "delta", content: redactSensitiveData(chunk.content) })}\n\n`
            );
          } else if (chunk.type === "done") {
            res.write(
              `data: ${JSON.stringify({ type: "done", agentId: agent.id, provider: chunk.provider ?? "gateway" })}\n\n`
            );
          }
        }

        res.end();
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/cancel",
    requireRole("org_owner", "ai_builder", "workflow_operator", "platform_admin"),
    requireScope("executions:run"),
    async (req, res, next) => {
      try {
        const cancelled = await cancelOrchestratedExecution(
          db,
          req.auth!.tenantId,
          String(req.params.id),
          req.auth!.userId,
          req.requestId
        );
        sendSuccess(res, cancelled);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
