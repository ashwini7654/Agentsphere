import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { hashApiKey } from "../lib/crypto";
import { AppError } from "../lib/errors";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole } from "../middleware/auth";

const createApiKeySchema = z.object({
  name: z.string().trim().min(2),
  scopes: z
    .array(
      z.enum([
        "agents:read",
        "agents:write",
        "executions:run",
        "knowledge:write",
      ])
    )
    .min(1),
  expiresInDays: z.number().int().min(1).max(365).optional(),
});

export function createApiKeysRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const result = await db.query(
        `SELECT id, name, key_prefix, scopes, expires_at, revoked_at, created_at
         FROM api_keys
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
    requireRole("org_owner", "platform_admin"),
    async (req, res, next) => {
      try {
        const body = validateBody(createApiKeySchema, req.body);
        const rawKey = `as_live_${crypto.randomBytes(24).toString("hex")}`;
        const keyPrefix = rawKey.slice(0, 12);
        const keyHash = hashApiKey(rawKey);
        const expiresAt = body.expiresInDays
          ? new Date(Date.now() + body.expiresInDays * 86_400_000).toISOString()
          : null;

        const result = await db.query<{
          id: string;
          name: string;
          key_prefix: string;
          scopes: string[];
          expires_at: string | null;
          created_at: string;
        }>(
          `INSERT INTO api_keys (tenant_id, created_by, name, key_prefix, key_hash, scopes, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           RETURNING id, name, key_prefix, scopes, expires_at, created_at`,
          [
            req.auth!.tenantId,
            req.auth!.userId,
            body.name,
            keyPrefix,
            keyHash,
            body.scopes,
            expiresAt,
          ]
        );

        sendSuccess(
          res,
          {
            ...result.rows[0],
            apiKey: rawKey,
          },
          {},
          201
        );
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/revoke",
    requireRole("org_owner", "platform_admin"),
    async (req, res, next) => {
      try {
        const result = await db.query(
          `UPDATE api_keys
           SET revoked_at = NOW()
           WHERE id = $1 AND tenant_id = $2 AND revoked_at IS NULL
           RETURNING id, revoked_at`,
          [req.params.id, req.auth!.tenantId]
        );
        if (result.rows.length === 0) {
          throw new AppError(404, "API_KEY_NOT_FOUND", "API key not found.");
        }
        sendSuccess(res, result.rows[0]);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
