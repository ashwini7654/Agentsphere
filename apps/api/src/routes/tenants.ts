import { Router } from "express";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";
import { parsePagination, sendSuccess } from "../lib/response";
import { createAuthMiddleware } from "../middleware/auth";

export function createTenantsRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const result = await db.query(
        `SELECT t.id, t.name, t.slug, t.plan, t.status, m.role
         FROM tenants t
         JOIN memberships m ON m.tenant_id = t.id
         WHERE m.user_id = $1
         ORDER BY t.created_at ASC
         LIMIT $2 OFFSET $3`,
        [req.auth!.userId, limit, offset]
      );
      sendSuccess(res, result.rows, { page, limit });
    } catch (err) {
      next(err);
    }
  });

  router.get("/:id", async (req, res, next) => {
    try {
      const result = await db.query(
        `SELECT t.id, t.name, t.slug, t.plan, t.status, m.role
         FROM tenants t
         JOIN memberships m ON m.tenant_id = t.id
         WHERE t.id = $1 AND m.user_id = $2`,
        [req.params.id, req.auth!.userId]
      );
      if (result.rows.length === 0) {
        throw new AppError(404, "TENANT_NOT_FOUND", "Tenant not found.");
      }
      sendSuccess(res, result.rows[0]);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
