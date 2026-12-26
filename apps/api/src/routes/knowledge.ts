import { Router } from "express";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import {
  callAiEngineIngest,
  callAiEngineReindex,
} from "../integrations/ai-engine-client";
import { AppError } from "../lib/errors";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole, requireScope } from "../middleware/auth";

const createKnowledgeSchema = z.object({
  filename: z.string().trim().min(1),
  sizeBytes: z.number().int().min(0),
  content: z.string().optional(),
});

export function createKnowledgeRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);

  router.get("/", async (req, res, next) => {
    try {
      const { page, limit, offset } = parsePagination(req);
      const result = await db.query(
        `SELECT id, tenant_id, filename, size_bytes, status, chunk_count, updated_at
         FROM knowledge_documents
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
    requireRole("org_owner", "ai_builder", "platform_admin"),
    requireScope("knowledge:write"),
    async (req, res, next) => {
      try {
        const body = validateBody(createKnowledgeSchema, req.body);
        const inserted = await db.query<{
          id: string;
          tenant_id: string;
          filename: string;
          size_bytes: number;
          status: string;
          chunk_count: number;
          updated_at: string;
        }>(
          `INSERT INTO knowledge_documents (tenant_id, filename, size_bytes, status, chunk_count)
           VALUES ($1, $2, $3, 'processing', 0)
           RETURNING id, tenant_id, filename, size_bytes, status, chunk_count, updated_at`,
          [req.auth!.tenantId, body.filename, body.sizeBytes]
        );

        const doc = inserted.rows[0];
        if (body.content && body.content.trim().length > 0) {
          const aiRes = await callAiEngineIngest({
            tenantId: req.auth!.tenantId,
            documentId: doc.id,
            filename: doc.filename,
            content: body.content,
          });
          if (aiRes.status === "indexed") {
            const updated = await db.query(
              `UPDATE knowledge_documents
               SET status = 'indexed', chunk_count = $3, updated_at = NOW()
               WHERE id = $1 AND tenant_id = $2
               RETURNING id, tenant_id, filename, size_bytes, status, chunk_count, updated_at`,
              [doc.id, req.auth!.tenantId, aiRes.chunkCount]
            );
            sendSuccess(res, updated.rows[0] ?? doc, {}, 201);
            return;
          }
        }

        sendSuccess(res, doc, {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.post(
    "/:id/reindex",
    requireRole("org_owner", "ai_builder", "platform_admin"),
    requireScope("knowledge:write"),
    async (req, res, next) => {
      try {
        const existing = await db.query<{ id: string }>(
          `SELECT id FROM knowledge_documents WHERE id = $1 AND tenant_id = $2`,
          [req.params.id, req.auth!.tenantId]
        );
        if (existing.rows.length === 0) {
          throw new AppError(
            404,
            "DOCUMENT_NOT_FOUND",
            "Knowledge document not found."
          );
        }

        const aiRes = await callAiEngineReindex({
          tenantId: req.auth!.tenantId,
          documentId: String(req.params.id),
        });

        const nextStatus = aiRes.status === "indexed" ? "indexed" : "processing";
        const result = await db.query(
          `UPDATE knowledge_documents
           SET status = $3,
               chunk_count = CASE WHEN $4 > 0 THEN $4 ELSE chunk_count END,
               updated_at = NOW()
           WHERE id = $1 AND tenant_id = $2
           RETURNING id, tenant_id, filename, size_bytes, status, chunk_count, updated_at`,
          [req.params.id, req.auth!.tenantId, nextStatus, aiRes.chunkCount]
        );

        sendSuccess(res, result.rows[0]);
      } catch (err) {
        next(err);
      }
    }
  );

  return router;
}
