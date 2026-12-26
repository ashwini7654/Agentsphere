import fs from "node:fs";
import path from "node:path";
import { createPgExecutor } from "./pool";

async function runMigrations() {
  const db = createPgExecutor();
  try {
    const migrationsDir = path.join(__dirname, "migrations");
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
      console.log(`Applying migration: ${file}`);
      await db.query(sql);
    }

    console.log("All migrations applied successfully.");
  } finally {
    await db.close();
  }
}

runMigrations().catch((err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
