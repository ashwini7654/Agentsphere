import { Router } from "express";
import { z } from "zod";
import { WORKFLOW_STEP_TYPES } from "@agentsphere/shared";
import type { DbExecutor } from "../db/pool";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole } from "../middleware/auth";

const saveWorkflowSchema = z.object({
  name: z.string().trim().min(2),
  description: z.string().default(""),
  status: z.enum(["active", "draft"]).default("draft"),
  steps: z
    .array(
      z.object({
        id: z.string(),
        order: z.number().int().min(1),
        type: z.enum(WORKFLOW_STEP_TYPES),
        name: z.string().min(1),
        config: z.record(z.string()).default({}),
      })
    )
    .default([]),
});

export function createWorkflowsRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const result = await db.query(
        `SELECT id, tenant_id, name, description, steps, status, updated_at
         FROM workflows
         WHERE tenant_id = $1
         ORDER BY updated_at DESC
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
    requireRole("org_owner", "ai_builder", "workflow_operator", "platform_admin"),
    async (req, res, next) => {
      try {
        const body = validateBody(saveWorkflowSchema, req.body);
        const result = await db.query(
          `INSERT INTO workflows (tenant_id, name, description, steps, status)
           VALUES ($1, $2, $3, $4::jsonb, $5)
           RETURNING id, tenant_id, name, description, steps, status, updated_at`,
          [
            req.auth!.tenantId,
            body.name,
            body.description,
            JSON.stringify(body.steps),
            body.status,
          ]
        );
        sendSuccess(res, result.rows[0], {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
