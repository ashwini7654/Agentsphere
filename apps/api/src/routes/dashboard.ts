import { Router } from "express";
import type { DbExecutor } from "../db/pool";
import { sendSuccess } from "../lib/response";
import { createAuthMiddleware } from "../middleware/auth";

export function createDashboardRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/kpis", async (req, res, next) => {
    try {
      const tenantId = req.auth!.tenantId;
      const [agentsRes, execRes, costRes, approvalRes] = await Promise.all([
        db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM agents WHERE tenant_id = $1 AND status = 'active'`,
          [tenantId]
        ),
        db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM executions WHERE tenant_id = $1`,
          [tenantId]
        ),
        db.query<{ total: string }>(
          `SELECT COALESCE(SUM(cost_usd), 0)::text AS total FROM token_usage_ledger WHERE tenant_id = $1`,
          [tenantId]
        ),
        db.query<{ count: string }>(
          `SELECT COUNT(*)::text AS count FROM approval_events WHERE tenant_id = $1 AND status = 'pending'`,
          [tenantId]
        ),
      ]);

      sendSuccess(res, {
        activeAgents: Number(agentsRes.rows[0]?.count ?? 0),
        executionsToday: Number(execRes.rows[0]?.count ?? 0),
        tokenCostUsd: Number(costRes.rows[0]?.total ?? 0),
        pendingApprovals: Number(approvalRes.rows[0]?.count ?? 0),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get("/usage", async (req, res, next) => {
    try {
      const result = await db.query<{
        date: string;
        executions: string;
        tokens: string;
        cost_usd: string;
      }>(
        `SELECT TO_CHAR(DATE_TRUNC('day', recorded_at), 'YYYY-MM-DD') AS date,
                COUNT(*)::text AS executions,
                COALESCE(SUM(total_tokens), 0)::text AS tokens,
                COALESCE(SUM(cost_usd), 0)::text AS cost_usd
         FROM token_usage_ledger
         WHERE tenant_id = $1
         GROUP BY DATE_TRUNC('day', recorded_at)
         ORDER BY DATE_TRUNC('day', recorded_at) ASC
         LIMIT 14`,
        [req.auth!.tenantId]
      );

      sendSuccess(
        res,
        result.rows.map((r) => ({
          date: r.date,
          executions: Number(r.executions),
          tokens: Number(r.tokens),
          costUsd: Number(r.cost_usd),
        }))
      );
    } catch (err) {
      next(err);
    }
  });

  return router;
}
