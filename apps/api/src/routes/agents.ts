import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";
import { promptGuardMiddleware } from "../lib/guardrails";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole, requireScope } from "../middleware/auth";

const createAgentSchema = z.object({
  name: z.string().trim().min(2),
  description: z.string().trim().min(5),
  systemPrompt: z.string().trim().min(5),
  model: z.string().trim().min(1),
  temperature: z.number().min(0).max(2).default(0.3),
  maxSteps: z.number().int().min(1).max(50).default(10),
  status: z.enum(["active", "draft", "paused"]).default("draft"),
});

const updateAgentSchema = createAgentSchema.partial();

export function createAgentsRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", requireScope("agents:read", "agents:write"), async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const status = typeof req.query.status === "string" ? req.query.status : null;

      const result = await db.query(
        `SELECT id, tenant_id, name, description, system_prompt, model, temperature, max_steps, status, updated_at
         FROM agents
         WHERE tenant_id = $1 AND ($2::text IS NULL OR status = $2)
         ORDER BY updated_at DESC
         LIMIT $3 OFFSET $4`,
        [req.auth!.tenantId, status, limit, offset]
      );

      sendSuccess(res, result.rows, { page, limit });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id", requireScope("agents:read", "agents:write"), async (req, res, next) => {
    try {
      const result = await db.query(
        `SELECT id, tenant_id, name, description, system_prompt, model, temperature, max_steps, status, updated_at
         FROM agents
         WHERE id = $1 AND tenant_id = $2`,
        [req.params.id, req.auth!.tenantId]
      );
      if (result.rows.length === 0) {
        throw new AppError(404, "AGENT_NOT_FOUND", "Agent not found.");
      }
      sendSuccess(res, result.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/",
    requireRole("org_owner", "ai_builder", "platform_admin"),
    requireScope("agents:write"),
    promptGuardMiddleware(["systemPrompt"]),
    async (req, res, next) => {
      try {
        const body = validateBody(createAgentSchema, req.body);

        const created = await db.withTransaction(async (tx) => {
          const agentRes = await tx.query<{ id: string }>(
            `INSERT INTO agents (tenant_id, name, description, system_prompt, model, temperature, max_steps, status, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
             RETURNING id, tenant_id, name, description, system_prompt, model, temperature, max_steps, status, updated_at`,
            [
              req.auth!.tenantId,
              body.name,
              body.description,
              body.systemPrompt,
              body.model,
              body.temperature,
              body.maxSteps,
              body.status,
              req.auth!.userId,
            ]
          );

          await tx.query(
            `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, request_id)
             VALUES ($1, $2, 'agent.create', 'agent', $3, $4)`,
            [
              req.auth!.tenantId,
              req.auth!.userId,
              agentRes.rows[0].id,
              req.requestId,
            ]
          );

          return agentRes.rows[0];
        });

        sendSuccess(res, created, {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/:id",
    requireRole("org_owner", "ai_builder", "platform_admin"),
    requireScope("agents:write"),
    promptGuardMiddleware(["systemPrompt"]),
    async (req, res, next) => {
      try {
        const body = validateBody(updateAgentSchema, req.body);
        const result = await db.query(
          `UPDATE agents
           SET name = COALESCE($3, name),
               description = COALESCE($4, description),
               system_prompt = COALESCE($5, system_prompt),
               model = COALESCE($6, model),
               temperature = COALESCE($7, temperature),
               max_steps = COALESCE($8, max_steps),
               status = COALESCE($9, status),
               updated_at = NOW()
           WHERE id = $1 AND tenant_id = $2
           RETURNING id, tenant_id, name, description, system_prompt, model, temperature, max_steps, status, updated_at`,
          [
            req.params.id,
            req.auth!.tenantId,
            body.name ?? null,
            body.description ?? null,
            body.systemPrompt ?? null,
            body.model ?? null,
            body.temperature ?? null,
            body.maxSteps ?? null,
            body.status ?? null,
          ]
        );
        if (result.rows.length === 0) {
          throw new AppError(404, "AGENT_NOT_FOUND", "Agent not found.");
        }
        sendSuccess(res, result.rows[0]);
      } catch (err) {
        next(err);
      }
    }
  );

  router.delete(
    "/:id",
    requireRole("org_owner", "platform_admin"),
    requireScope("agents:write"),
    async (req, res, next) => {
      try {
        const result = await db.query(
          `DELETE FROM agents WHERE id = $1 AND tenant_id = $2 RETURNING id`,
          [req.params.id, req.auth!.tenantId]
        );
        if (result.rows.length === 0) {
          throw new AppError(404, "AGENT_NOT_FOUND", "Agent not found.");
        }
        sendSuccess(res, { deleted: true, id: req.params.id });
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
