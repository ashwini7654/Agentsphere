import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole } from "../middleware/auth";

const createPromptSchema = z.object({
  agentId: z.string().uuid().optional(),
  name: z.string().trim().min(2),
  version: z.string().trim().min(1),
  content: z.string().trim().min(5),
});

export function createPromptsRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const result = await db.query(
        `SELECT id, tenant_id, agent_id, name, version, content, is_production, created_at
         FROM prompt_versions
         WHERE tenant_id = $1
         ORDER BY created_at DESC
         LIMIT $2 OFFSET $3`,
        [req.auth!.tenantId, limit, offset]
      );
      sendSuccess(res, result.rows, { page, limit });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/",
    requireRole("org_owner", "ai_builder", "platform_admin"),
    async (req, res, next) => {
      try {
        const body = validateBody(createPromptSchema, req.body);
        const result = await db.query(
          `INSERT INTO prompt_versions (tenant_id, agent_id, name, version, content, is_production, author_id)
           VALUES ($1, $2, $3, $4, $5, FALSE, $6)
           RETURNING id, tenant_id, agent_id, name, version, content, is_production, created_at`,
          [
            req.auth!.tenantId,
            body.agentId ?? null,
            body.name,
            body.version,
            body.content,
            req.auth!.userId,
          ]
        );
        sendSuccess(res, result.rows[0], {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/promote",
    requireRole("org_owner", "ai_builder", "platform_admin"),
    async (req, res, next) => {
      try {
        const promoted = await db.withTransaction(async (tx) => {
          const targetRes = await tx.query<{ id: string; name: string }>(
            `SELECT id, name FROM prompt_versions WHERE id = $1 AND tenant_id = $2`,
            [req.params.id, req.auth!.tenantId]
          );
          if (targetRes.rows.length === 0) {
            throw new AppError(
              404,
              "PROMPT_NOT_FOUND",
              "Prompt version not found."
            );
          }

          await tx.query(
            `UPDATE prompt_versions SET is_production = FALSE WHERE tenant_id = $1 AND name = $2`,
            [req.auth!.tenantId, targetRes.rows[0].name]
          );

          const updated = await tx.query(
            `UPDATE prompt_versions SET is_production = TRUE WHERE id = $1 AND tenant_id = $2
             RETURNING id, tenant_id, agent_id, name, version, content, is_production, created_at`,
            [req.params.id, req.auth!.tenantId]
          );

          await tx.query(
            `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, request_id)
             VALUES ($1, $2, 'prompt.promote', 'prompt_version', $3, $4)`,
            [req.auth!.tenantId, req.auth!.userId, req.params.id, req.requestId]
          );

          return updated.rows[0];
        });

        sendSuccess(res, promoted);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
