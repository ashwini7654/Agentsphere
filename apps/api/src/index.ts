import { APP_NAME, DEFAULT_API_PORT } from "@agentsphere/shared";
import { createApp } from "./app";
import { createPgExecutor } from "./db/pool";
import { logError, logInfo } from "./lib/logger";
import { createBullMqManager, createNoopQueueManager } from "./lib/queue";

const port = Number(process.env.API_PORT) || DEFAULT_API_PORT;
const db = createPgExecutor();
const queueManager = process.env.REDIS_URL
  ? createBullMqManager(db, process.env.REDIS_URL)
  : createNoopQueueManager();

const app = createApp(db, { queueManager });

const server = app.listen(port, () => {
  logInfo("server.started", {
    service: `${APP_NAME}-api`,
    port,
    redisEnabled: queueManager.enabled,
  });
});

let shuttingDown = false;

async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logInfo("server.shutdown_started", { signal });

  const forceTimer = setTimeout(() => {
    logError("server.shutdown_timeout", { signal });
    process.exit(1);
  }, 10_000);
  forceTimer.unref();

  server.close(async () => {
    await queueManager.close();
    await db.close();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
