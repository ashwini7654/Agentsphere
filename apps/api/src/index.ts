import { APP_NAME, DEFAULT_API_PORT } from "@agentsphere/shared";
import { createApp } from "./app";
import { createPgExecutor } from "./db/pool";

const port = Number(process.env.API_PORT) || DEFAULT_API_PORT;
const db = createPgExecutor();
const app = createApp(db);

const server = app.listen(port, () => {
  console.log(`${APP_NAME} API listening on port ${port}`);
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
