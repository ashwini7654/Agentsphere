import cors from "cors";
import express from "express";
import { APP_NAME } from "@agentsphere/shared";
import type { DbExecutor } from "./db/pool";
import { AppError, errorHandler } from "./lib/errors";
import { requestLoggerMiddleware } from "./lib/logger";
import { createNoopQueueManager, type QueueManager } from "./lib/queue";
import { sendSuccess } from "./lib/response";
import {
  metricsMiddleware,
  renderPrometheusMetrics,
} from "./middleware/metrics";
import { requestIdMiddleware } from "./middleware/request-id";
import { createAgentsRouter } from "./routes/agents";
import { createApiKeysRouter } from "./routes/api-keys";
import { createApprovalsRouter } from "./routes/approvals";
import { createAuthRouter } from "./routes/auth";
import { createDashboardRouter } from "./routes/dashboard";
import { createExecutionsRouter } from "./routes/executions";
import { createKnowledgeRouter } from "./routes/knowledge";
import { createPromptsRouter } from "./routes/prompts";
import { createTenantsRouter } from "./routes/tenants";
import { createToolsRouter } from "./routes/tools";
import { createUsageRouter } from "./routes/usage";
import { createWorkflowsRouter } from "./routes/workflows";

export interface AppOptions {
  queueManager?: QueueManager;
}

export function createApp(db: DbExecutor, options: AppOptions = {}) {
  const queueManager = options.queueManager ?? createNoopQueueManager();
  const app = express();

  app.use(
    cors({
      origin: process.env.CORS_ORIGIN || "http://localhost:3000",
      credentials: true,
    })
  );
  app.use(express.json({ limit: "2mb" }));
  app.use(requestIdMiddleware);
  app.use(requestLoggerMiddleware);
  app.use(metricsMiddleware);

  app.get("/health", (_req, res) => {
    sendSuccess(res, {
      service: `${APP_NAME}-api`,
      status: "ok",
    });
  });

  app.get("/ready", async (_req, res, next) => {
    try {
      const [dbOk, redisOk] = await Promise.all([
        db.healthCheck(),
        queueManager.healthCheck(),
      ]);
      if (!dbOk) {
        throw new AppError(
          503,
          "DATABASE_UNAVAILABLE",
          "Database connection check failed."
        );
      }
      if (!redisOk) {
        throw new AppError(
          503,
          "REDIS_UNAVAILABLE",
          "Redis connection check failed."
        );
      }
      sendSuccess(res, {
        service: `${APP_NAME}-api`,
        database: "ready",
        redis: queueManager.enabled ? "ready" : "disabled",
      });
    } catch (err) {
      next(err);
    }
  });

  app.get("/metrics", (_req, res) => {
    res.setHeader("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
    res.status(200).send(renderPrometheusMetrics());
  });

  const v1 = express.Router();
  v1.use("/auth", createAuthRouter(db));
  v1.use("/api-keys", createApiKeysRouter(db));
  v1.use("/dashboard", createDashboardRouter(db));
  v1.use("/tenants", createTenantsRouter(db));
  v1.use("/agents", createAgentsRouter(db));
  v1.use("/prompts", createPromptsRouter(db));
  v1.use("/tools", createToolsRouter(db));
  v1.use("/knowledge", createKnowledgeRouter(db, queueManager));
  v1.use("/workflows", createWorkflowsRouter(db));
  v1.use("/executions", createExecutionsRouter(db));
  v1.use("/approvals", createApprovalsRouter(db));
  v1.use("/usage", createUsageRouter(db));

  app.use("/api/v1", v1);

  app.use((_req, _res, next) => {
    next(new AppError(404, "NOT_FOUND", "Endpoint not found."));
  });

  app.use(errorHandler);

  return app;
}
