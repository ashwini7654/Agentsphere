import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole } from "../middleware/auth";

const createToolSchema = z.object({
  name: z.string().trim().min(2),
  description: z.string().trim().min(3),
  schema: z.record(z.unknown()).default({}),
  enabledForTenant: z.boolean().default(true),
});

const toggleToolSchema = z.object({
  enabledForTenant: z.boolean(),
});

const secretSchema = z.object({
  secretValue: z.string().min(4),
});

const permissionSchema = z.object({
  agentId: z.string().uuid(),
  toolId: z.string().uuid(),
  allowed: z.boolean(),
});

export function createToolsRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const result = await db.query(
        `SELECT t.id, t.name, t.description, t.json_schema AS schema, t.enabled_for_tenant,
                (t.secret_id IS NOT NULL) AS has_secret,
                COALESCE(s.masked_preview, '') AS masked_secret
         FROM tool_definitions t
         LEFT JOIN encrypted_secrets s ON s.id = t.secret_id
         WHERE t.tenant_id = $1
         ORDER BY t.name ASC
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
        const body = validateBody(createToolSchema, req.body);
        const result = await db.query(
          `INSERT INTO tool_definitions (tenant_id, name, description, json_schema, enabled_for_tenant)
           VALUES ($1, $2, $3, $4::jsonb, $5)
           RETURNING id, name, description, json_schema AS schema, enabled_for_tenant`,
          [
            req.auth!.tenantId,
            body.name,
            body.description,
            JSON.stringify(body.schema),
            body.enabledForTenant,
          ]
        );
        sendSuccess(res, result.rows[0], {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/:id/toggle",
    requireRole("org_owner", "platform_admin"),
    async (req, res, next) => {
      try {
        const body = validateBody(toggleToolSchema, req.body);
        const result = await db.query(
          `UPDATE tool_definitions
           SET enabled_for_tenant = $3, updated_at = NOW()
           WHERE id = $1 AND tenant_id = $2
           RETURNING id, name, enabled_for_tenant`,
          [req.params.id, req.auth!.tenantId, body.enabledForTenant]
        );
        if (result.rows.length === 0) {
          throw new AppError(404, "TOOL_NOT_FOUND", "Tool not found.");
        }
        sendSuccess(res, result.rows[0]);
      } catch (err) {
        next(err);
      }
    }
  );

  router.patch(
    "/:id/secret",
    requireRole("org_owner", "platform_admin"),
    async (req, res, next) => {
      try {
        const body = validateBody(secretSchema, req.body);
        const masked =
          body.secretValue.length > 6
            ? `${body.secretValue.slice(0, 3)}••••${body.secretValue.slice(-3)}`
            : "••••••";
        const ciphertext = crypto
          .createHash("sha256")
          .update(body.secretValue)
          .digest("hex");

        const updated = await db.withTransaction(async (tx) => {
          const toolRes = await tx.query<{ id: string; name: string }>(
            `SELECT id, name FROM tool_definitions WHERE id = $1 AND tenant_id = $2`,
            [req.params.id, req.auth!.tenantId]
          );
          if (toolRes.rows.length === 0) {
            throw new AppError(404, "TOOL_NOT_FOUND", "Tool not found.");
          }

          const secretRes = await tx.query<{ id: string }>(
            `INSERT INTO encrypted_secrets (tenant_id, name, ciphertext, masked_preview)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (tenant_id, name) DO UPDATE
             SET ciphertext = EXCLUDED.ciphertext, masked_preview = EXCLUDED.masked_preview, updated_at = NOW()
             RETURNING id`,
            [req.auth!.tenantId, `tool_${toolRes.rows[0].name}`, ciphertext, masked]
          );

          await tx.query(
            `UPDATE tool_definitions SET secret_id = $3, updated_at = NOW()
             WHERE id = $1 AND tenant_id = $2`,
            [req.params.id, req.auth!.tenantId, secretRes.rows[0].id]
          );

          return { id: req.params.id, hasSecret: true, maskedSecret: masked };
        });

        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/permissions",
    requireRole("org_owner", "ai_builder", "platform_admin"),
    async (req, res, next) => {
      try {
        const body = validateBody(permissionSchema, req.body);
        const result = await db.query(
          `INSERT INTO agent_tool_permissions (tenant_id, agent_id, tool_id, allowed)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (agent_id, tool_id) DO UPDATE SET allowed = EXCLUDED.allowed
           RETURNING id, tenant_id, agent_id, tool_id, allowed`,
          [req.auth!.tenantId, body.agentId, body.toolId, body.allowed]
        );
        sendSuccess(res, result.rows[0], {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
