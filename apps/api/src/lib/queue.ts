import { Queue, Worker, type Job } from "bullmq";
import IORedis from "ioredis";
import type { DbExecutor } from "../db/pool";
import {
  callAiEngineIngest,
  callAiEngineReindex,
} from "../integrations/ai-engine-client";
import {
  startOrchestratedExecution,
  type StartExecutionParams,
} from "../orchestration/engine";

export interface KnowledgeIngestionJob {
  tenantId: string;
  documentId: string;
  filename: string;
  content?: string;
  mode: "ingest" | "reindex";
}

export interface ExecutionJob extends StartExecutionParams {
  idempotencyKey: string;
}

export interface QueueCounts {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
}

export interface QueueManager {
  enabled: boolean;
  enqueueKnowledgeIngestion(
    job: KnowledgeIngestionJob
  ): Promise<{ jobId: string; queued: boolean }>;
  enqueueExecution(
    job: ExecutionJob
  ): Promise<{ jobId: string; queued: boolean }>;
  healthCheck(): Promise<boolean>;
  getQueueStats(): Promise<{
    ingestion: QueueCounts;
    execution: QueueCounts;
  }>;
  close(): Promise<void>;
}

const EMPTY_COUNTS: QueueCounts = {
  waiting: 0,
  active: 0,
  completed: 0,
  failed: 0,
};

export function createNoopQueueManager(): QueueManager {
  return {
    enabled: false,
    async enqueueKnowledgeIngestion(job) {
      return {
        jobId: `noop-ingest-${job.documentId}`,
        queued: false,
      };
    },
    async enqueueExecution(job) {
      return {
        jobId: `noop-exec-${job.idempotencyKey}`,
        queued: false,
      };
    },
    async healthCheck() {
      return true;
    },
    async getQueueStats() {
      return {
        ingestion: { ...EMPTY_COUNTS },
        execution: { ...EMPTY_COUNTS },
      };
    },
    async close() {},
  };
}

export function createBullMqManager(
  db: DbExecutor,
  redisUrl = process.env.REDIS_URL || "redis://localhost:6379"
): QueueManager {
  const connection = new IORedis(redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: true,
  });

  const defaultJobOptions = {
    attempts: 3,
    backoff: {
      type: "exponential" as const,
      delay: 1000,
    },
    removeOnComplete: 100,
    removeOnFail: 200,
  };

  const ingestionQueue = new Queue<KnowledgeIngestionJob>(
    "knowledge-ingestion",
    {
      connection,
      defaultJobOptions,
    }
  );

  const executionQueue = new Queue<ExecutionJob>("agent-execution", {
    connection,
    defaultJobOptions,
  });

  const ingestionWorker = new Worker<KnowledgeIngestionJob>(
    "knowledge-ingestion",
    async (job: Job<KnowledgeIngestionJob>) => {
      const { tenantId, documentId, filename, content, mode } = job.data;
      const aiRes =
        mode === "reindex"
          ? await callAiEngineReindex({ tenantId, documentId })
          : await callAiEngineIngest({
              tenantId,
              documentId,
              filename,
              content: content ?? "",
            });

      if (aiRes.status !== "indexed") {
        throw new Error(
          `AI engine returned non-indexed status: ${aiRes.status}`
        );
      }

      await db.query(
        `UPDATE knowledge_documents
         SET status = 'indexed',
             chunk_count = CASE WHEN $3 > 0 THEN $3 ELSE chunk_count END,
             updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2`,
        [documentId, tenantId, aiRes.chunkCount]
      );
    },
    { connection, concurrency: 4 }
  );

  ingestionWorker.on("failed", async (job, err) => {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade >= maxAttempts) {
      try {
        await db.query(
          `UPDATE knowledge_documents
           SET status = 'failed', updated_at = NOW()
           WHERE id = $1 AND tenant_id = $2`,
          [job.data.documentId, job.data.tenantId]
        );
        await db.query(
          `INSERT INTO audit_logs (tenant_id, action, resource_type, resource_id, metadata)
           VALUES ($1, 'knowledge.ingestion_failed', 'knowledge_document', $2, $3::jsonb)`,
          [
            job.data.tenantId,
            job.data.documentId,
            JSON.stringify({ jobId: job.id, error: err.message }),
          ]
        );
      } catch {
        // Avoid throwing inside worker event handler
      }
    }
  });

  const executionWorker = new Worker<ExecutionJob>(
    "agent-execution",
    async (job: Job<ExecutionJob>) => {
      await startOrchestratedExecution(db, job.data);
    },
    { connection, concurrency: 4 }
  );

  executionWorker.on("failed", async (job, err) => {
    if (!job) return;
    const maxAttempts = job.opts.attempts ?? 3;
    if (job.attemptsMade >= maxAttempts) {
      try {
        await db.query(
          `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, metadata)
           VALUES ($1, $2, 'execution.job_failed', 'agent', $3, $4::jsonb)`,
          [
            job.data.tenantId,
            job.data.userId,
            job.data.agentId,
            JSON.stringify({
              jobId: job.id,
              idempotencyKey: job.data.idempotencyKey,
              error: err.message,
            }),
          ]
        );
      } catch {
        // Avoid throwing inside worker event handler
      }
    }
  });

  return {
    enabled: true,

    async enqueueKnowledgeIngestion(job) {
      const jobId = `ingest-${job.mode}-${job.documentId}`;
      await ingestionQueue.add(job.mode, job, { jobId });
      return { jobId, queued: true };
    },

    async enqueueExecution(job) {
      const jobId = `exec-${job.tenantId}-${job.idempotencyKey}`;
      await executionQueue.add("run", job, { jobId });
      return { jobId, queued: true };
    },

    async healthCheck() {
      try {
        if (connection.status === "wait") {
          await connection.connect();
        }
        const pong = await connection.ping();
        return pong === "PONG";
      } catch {
        return false;
      }
    },

    async getQueueStats() {
      const [ingCounts, execCounts] = await Promise.all([
        ingestionQueue.getJobCounts("waiting", "active", "completed", "failed"),
        executionQueue.getJobCounts("waiting", "active", "completed", "failed"),
      ]);

      return {
        ingestion: {
          waiting: ingCounts.waiting ?? 0,
          active: ingCounts.active ?? 0,
          completed: ingCounts.completed ?? 0,
          failed: ingCounts.failed ?? 0,
        },
        execution: {
          waiting: execCounts.waiting ?? 0,
          active: execCounts.active ?? 0,
          completed: execCounts.completed ?? 0,
          failed: execCounts.failed ?? 0,
        },
      };
    },

    async close() {
      await Promise.all([ingestionWorker.close(), executionWorker.close()]);
      await Promise.all([ingestionQueue.close(), executionQueue.close()]);
      if (connection.status !== "end") {
        await connection.quit().catch(() => connection.disconnect());
      }
    },
  };
}
