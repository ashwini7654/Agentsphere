import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole } from "../middleware/auth";
import { resumeExecutionAfterApproval } from "../orchestration/engine";

const decisionSchema = z.object({
  decision: z.enum(["approved", "rejected"]),
  reason: z.string().trim().optional(),
});

export function createApprovalsRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const status = typeof req.query.status === "string" ? req.query.status : null;

      const result = await db.query(
        `SELECT id, tenant_id, execution_id, agent_name, action_summary, risk_level, status, reason, created_at
         FROM approval_events
         WHERE tenant_id = $1 AND ($2::text IS NULL OR status = $2)
         ORDER BY created_at DESC
         LIMIT $3 OFFSET $4`,
        [req.auth!.tenantId, status, limit, offset]
      );
      sendSuccess(res, result.rows, { page, limit });
    } catch (err) {
      next(err);
    }
  });

  router.post(
    "/:id/decision",
    requireRole("org_owner", "workflow_operator", "platform_admin"),
    async (req, res, next) => {
      try {
        const body = validateBody(decisionSchema, req.body);
        if (body.decision === "rejected" && (!body.reason || body.reason.length < 3)) {
          throw new AppError(
            400,
            "REASON_REQUIRED",
            "A rejection reason is required."
          );
        }

        const updated = await resumeExecutionAfterApproval(db, {
          tenantId: req.auth!.tenantId,
          approvalId: String(req.params.id),
          reviewerId: req.auth!.userId,
          decision: body.decision,
          reason: body.reason,
          requestId: req.requestId,
        });

        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
