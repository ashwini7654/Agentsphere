import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole } from "../middleware/auth";

const simulateBillingSchema = z.object({
  targetPlan: z.enum(["Starter", "Growth", "Enterprise"]),
});

export function createUsageRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/summary", async (req, res, next) => {
    try {
      const result = await db.query(
        `SELECT t.plan AS plan_name,
                COALESCE(sp.monthly_token_quota, 5000000) AS monthly_token_quota,
                COALESCE(sp.monthly_execution_quota, 25000) AS monthly_execution_quota,
                COALESCE(SUM(l.total_tokens), 0) AS tokens_used,
                COALESCE(SUM(l.cost_usd), 0) AS estimated_spend_usd
         FROM tenants t
         LEFT JOIN subscription_plans sp ON sp.name = t.plan
         LEFT JOIN token_usage_ledger l ON l.tenant_id = t.id
         WHERE t.id = $1
         GROUP BY t.plan, sp.monthly_token_quota, sp.monthly_execution_quota`,
        [req.auth!.tenantId]
      );
      sendSuccess(res, result.rows[0] ?? null);
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/billing/simulate",
    requireRole("org_owner", "platform_admin"),
    async (req, res, next) => {
      try {
        const body = validateBody(simulateBillingSchema, req.body);
        const planRes = await db.query(
          `SELECT name, monthly_token_quota, monthly_execution_quota, price_usd
           FROM subscription_plans WHERE name = $1`,
          [body.targetPlan]
        );
        sendSuccess(res, {
          targetPlan: body.targetPlan,
          planDetails: planRes.rows[0] ?? null,
        });
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/audit-logs", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const result = await db.query(
        `SELECT id, tenant_id, actor_user_id, action, resource_type, resource_id, metadata, request_id, created_at
         FROM audit_logs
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

  return router;
}
