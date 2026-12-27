import path from "node:path";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import type { DbExecutor } from "../db/pool";
import {
  callAiEngineChunks,
  callAiEngineIngest,
  callAiEngineIngestFile,
  callAiEngineReindex,
} from "../integrations/ai-engine-client";
import { AppError } from "../lib/errors";
import type { QueueManager } from "../lib/queue";
import { parsePagination, sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import { createAuthMiddleware, requireRole, requireScope } from "../middleware/auth";

const ALLOWED_UPLOAD_EXTENSIONS = new Set([".txt", ".md", ".pdf", ".docx", ".csv"]);
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

const createKnowledgeSchema = z.object({
  filename: z.string().trim().min(1),
  sizeBytes: z.number().int().min(0),
  content: z.string().optional(),
});

export function createKnowledgeRouter(
  db: DbExecutor,
  queueManager?: QueueManager
): Router {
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
        const useAsync =
          req.query.async === "true" && Boolean(queueManager?.enabled);

        if (useAsync && queueManager) {
          const enqueued = await queueManager.enqueueKnowledgeIngestion({
            tenantId: req.auth!.tenantId,
            documentId: doc.id,
            filename: doc.filename,
            content: body.content,
            mode: "ingest",
          });
          sendSuccess(res, { ...doc, ...enqueued }, {}, 202);
          return;
        }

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
    "/upload",
    requireRole("org_owner", "ai_builder", "platform_admin"),
    requireScope("knowledge:write"),
    upload.single("file"),
    async (req, res, next) => {
      try {
        const file = req.file;
        if (!file) {
          throw new AppError(400, "FILE_REQUIRED", "A file must be uploaded.");
        }

        const safeName = path.basename(file.originalname).replace(/[^A-Za-z0-9._-]/g, "_");
        const ext = path.extname(safeName).toLowerCase();
        if (!ALLOWED_UPLOAD_EXTENSIONS.has(ext)) {
          throw new AppError(
            415,
            "UNSUPPORTED_MEDIA_TYPE",
            `Unsupported file type '${ext || "none"}'. Allowed: .txt, .md, .pdf, .docx, .csv.`
          );
        }
        if (file.size === 0) {
          throw new AppError(400, "EMPTY_FILE", "Uploaded file cannot be empty.");
        }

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
          [req.auth!.tenantId, safeName, file.size]
        );
        const doc = inserted.rows[0];

        if (req.query.async === "true" && queueManager?.enabled) {
          const enqueued = await queueManager.enqueueKnowledgeIngestion({
            tenantId: req.auth!.tenantId,
            documentId: doc.id,
            filename: doc.filename,
            content: file.buffer.toString("utf-8"),
            mode: "ingest",
          });
          sendSuccess(res, { ...doc, ...enqueued }, {}, 202);
          return;
        }

        const aiRes = await callAiEngineIngestFile({
          tenantId: req.auth!.tenantId,
          documentId: doc.id,
          filename: safeName,
          buffer: file.buffer,
          mimeType: file.mimetype,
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

        sendSuccess(res, doc, {}, 201);
      } catch (err) {
        next(err);
      }
    }
  );

  router.get("/:id/chunks", async (req, res, next) => {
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
      const chunks = await callAiEngineChunks({
        tenantId: req.auth!.tenantId,
        documentId: String(req.params.id),
      });
      sendSuccess(res, chunks);
    } catch (err) {
      next(err);
    }
  });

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

        const useAsync =
          req.query.async === "true" && Boolean(queueManager?.enabled);

        if (useAsync && queueManager) {
          const enqueued = await queueManager.enqueueKnowledgeIngestion({
            tenantId: req.auth!.tenantId,
            documentId: String(req.params.id),
            filename: "",
            mode: "reindex",
          });
          sendSuccess(
            res,
            {
              id: req.params.id,
              status: "processing",
              ...enqueued,
            },
            {},
            202
          );
          return;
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
