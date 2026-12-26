import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole } from "../middleware/auth";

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

        const updated = await db.withTransaction(async (tx) => {
          const approvalRes = await tx.query<{
            id: string;
            execution_id: string;
            status: string;
          }>(
            `SELECT id, execution_id, status
             FROM approval_events
             WHERE id = $1 AND tenant_id = $2`,
            [req.params.id, req.auth!.tenantId]
          );

          if (approvalRes.rows.length === 0) {
            throw new AppError(
              404,
              "APPROVAL_NOT_FOUND",
              "Approval request not found."
            );
          }

          if (approvalRes.rows[0].status !== "pending") {
            throw new AppError(
              409,
              "ALREADY_DECIDED",
              "Approval request has already been resolved."
            );
          }

          const decided = await tx.query(
            `UPDATE approval_events
             SET status = $3, reason = $4, reviewed_by = $5, decided_at = NOW()
             WHERE id = $1 AND tenant_id = $2
             RETURNING id, execution_id, status, reason, decided_at`,
            [
              req.params.id,
              req.auth!.tenantId,
              body.decision,
              body.reason ?? null,
              req.auth!.userId,
            ]
          );

          const nextExecStatus =
            body.decision === "approved" ? "completed" : "failed";
          await tx.query(
            `UPDATE executions SET status = $3, completed_at = NOW()
             WHERE id = $1 AND tenant_id = $2`,
            [approvalRes.rows[0].execution_id, req.auth!.tenantId, nextExecStatus]
          );

          await tx.query(
            `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, metadata, request_id)
             VALUES ($1, $2, 'approval.decision', 'approval_event', $3, $4::jsonb, $5)`,
            [
              req.auth!.tenantId,
              req.auth!.userId,
              req.params.id,
              JSON.stringify({ decision: body.decision }),
              req.requestId,
            ]
          );

          return decided.rows[0];
        });

        sendSuccess(res, updated);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
