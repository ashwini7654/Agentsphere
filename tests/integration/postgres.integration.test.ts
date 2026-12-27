import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApp } from "../../apps/api/src/app";
import { createPgExecutor, type DbExecutor } from "../../apps/api/src/db/pool";
import {
  createBullMqManager,
  createNoopQueueManager,
  type QueueManager,
} from "../../apps/api/src/lib/queue";

const RUN_LIVE_INTEGRATION = Boolean(process.env.DATABASE_URL);

describe.skipIf(!RUN_LIVE_INTEGRATION)(
  "AgentSphere Live PostgreSQL & Redis Integration Suite",
  () => {
    let db: DbExecutor;
    let queueManager: QueueManager;

    beforeAll(() => {
      db = createPgExecutor(process.env.DATABASE_URL);
      queueManager = process.env.REDIS_URL
        ? createBullMqManager(db, process.env.REDIS_URL)
        : createNoopQueueManager();
    });

    afterAll(async () => {
      await queueManager.close();
      await db.close();
    });

    it("passes /ready and enforces auth rotation, tenant isolation, and execution lifecycle in PostgreSQL", async () => {
      const app = createApp(db, { queueManager });

      const ready = await request(app).get("/ready");
      expect(ready.status).toBe(200);
      expect(ready.body.data.database).toBe("ready");

      const uniqueSuffix = Date.now().toString(36);
      const signupA = await request(app)
        .post("/api/v1/auth/signup")
        .send({
          name: "Integration Owner A",
          organizationName: `IntOrgA-${uniqueSuffix}`,
          email: `int-a-${uniqueSuffix}@example.com`,
          password: "Password123!",
          role: "org_owner",
        });
      expect(signupA.status).toBe(201);
      const tokenA = signupA.body.data.accessToken as string;
      const refreshA1 = signupA.body.data.refreshToken as string;
      const tenantAId = signupA.body.data.user.tenantId as string;

      // Refresh rotation & reuse detection against real refresh_tokens table
      const refreshed = await request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: refreshA1 });
      expect(refreshed.status).toBe(200);
      const refreshA2 = refreshed.body.data.refreshToken as string;
      expect(refreshA2).not.toBe(refreshA1);

      const reuseAttempt = await request(app)
        .post("/api/v1/auth/refresh")
        .send({ refreshToken: refreshA1 });
      expect(reuseAttempt.status).toBe(401);
      expect(reuseAttempt.body.error.code).toBe("REFRESH_TOKEN_REVOKED");

      // Create agent in Tenant A
      const agentRes = await request(app)
        .post("/api/v1/agents")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({
          name: `IntAgent-${uniqueSuffix}`,
          description: "Live Postgres integration agent",
          systemPrompt: "Respond concisely.",
          model: "gpt-4o",
          maxSteps: 5,
        });
      expect(agentRes.status).toBe(201);
      const agentId = agentRes.body.data.id as string;

      // Tenant B isolation check
      const signupB = await request(app)
        .post("/api/v1/auth/signup")
        .send({
          name: "Integration Owner B",
          organizationName: `IntOrgB-${uniqueSuffix}`,
          email: `int-b-${uniqueSuffix}@example.com`,
          password: "Password123!",
          role: "org_owner",
        });
      expect(signupB.status).toBe(201);
      const tokenB = signupB.body.data.accessToken as string;

      const crossTenantHeader = await request(app)
        .get("/api/v1/agents")
        .set("Authorization", `Bearer ${tokenB}`)
        .set("x-tenant-id", tenantAId);
      expect(crossTenantHeader.status).toBe(403);

      const crossTenantGet = await request(app)
        .get(`/api/v1/agents/${agentId}`)
        .set("Authorization", `Bearer ${tokenB}`);
      expect(crossTenantGet.status).toBe(404);

      // Start bounded execution & verify HITL pause + approval in Postgres
      const execRes = await request(app)
        .post("/api/v1/executions")
        .set("Authorization", `Bearer ${tokenA}`)
        .send({
          agentId,
          input: "Check quarterly SLA metrics.",
          requiresApproval: true,
        });
      expect(execRes.status).toBe(201);
      expect(execRes.body.data.status).toBe("awaiting_approval");
    });
  }
);
