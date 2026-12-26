import crypto from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { QueryResult, QueryResultRow } from "pg";
import { createApp } from "../app";
import type { DbClient, DbExecutor } from "../db/pool";

interface InMemoryState {
  tenants: Array<{ id: string; name: string; slug: string; plan: string; status: string }>;
  users: Array<{ id: string; name: string; email: string; password_hash: string; is_active: boolean }>;
  memberships: Array<{ id: string; tenant_id: string; user_id: string; role: string }>;
  agents: Array<{
    id: string;
    tenant_id: string;
    name: string;
    description: string;
    system_prompt: string;
    model: string;
    temperature: number;
    max_steps: number;
    status: string;
    created_by: string;
    updated_at: string;
  }>;
  audit_logs: Array<{ id: string; tenant_id: string; action: string }>;
}

function createFakeDb(options: { failAuditInsert?: boolean; dbHealthy?: boolean } = {}): {
  db: DbExecutor;
  state: InMemoryState;
} {
  const state: InMemoryState = {
    tenants: [],
    users: [],
    memberships: [],
    agents: [],
    audit_logs: [],
  };

  function makeQueryClient(target: InMemoryState): DbClient {
    return {
      async query<T extends QueryResultRow = QueryResultRow>(
        text: string,
        params: unknown[] = []
      ): Promise<QueryResult<T>> {
        const sql = text.replace(/\s+/g, " ").trim();

        if (sql.startsWith("SELECT id FROM users WHERE email =")) {
          const rows = target.users.filter((u) => u.email === params[0]);
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }

        if (sql.startsWith("SELECT id, name, email, password_hash, is_active FROM users WHERE email =")) {
          const rows = target.users.filter((u) => u.email === params[0]);
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }

        if (sql.startsWith("SELECT id, name, email FROM users WHERE id =")) {
          const rows = target.users.filter((u) => u.id === params[0]);
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }

        if (sql.startsWith("INSERT INTO tenants")) {
          const row = {
            id: crypto.randomUUID(),
            name: String(params[0]),
            slug: String(params[1]),
            plan: "Starter",
            status: "active",
          };
          target.tenants.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }

        if (sql.startsWith("INSERT INTO users")) {
          const row = {
            id: crypto.randomUUID(),
            name: String(params[0]),
            email: String(params[1]),
            password_hash: String(params[2]),
            is_active: true,
          };
          target.users.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }

        if (sql.startsWith("INSERT INTO memberships")) {
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            user_id: String(params[1]),
            role: String(params[2]),
          };
          target.memberships.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }

        if (sql.startsWith("SELECT tenant_id, role FROM memberships WHERE user_id =")) {
          const rows = target.memberships.filter((m) => m.user_id === params[0]);
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }

        if (sql.includes("FROM memberships m JOIN tenants t")) {
          const rows = target.memberships
            .filter((m) => m.user_id === params[0])
            .map((m) => {
              const t = target.tenants.find((x) => x.id === m.tenant_id)!;
              return { ...t, role: m.role };
            });
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }

        if (sql.startsWith("INSERT INTO audit_logs")) {
          if (options.failAuditInsert) {
            throw new Error("Simulated DB constraint failure during transaction");
          }
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            action: "logged",
          };
          target.audit_logs.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }

        if (sql.startsWith("INSERT INTO agents")) {
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            name: String(params[1]),
            description: String(params[2]),
            system_prompt: String(params[3]),
            model: String(params[4]),
            temperature: Number(params[5]),
            max_steps: Number(params[6]),
            status: String(params[7]),
            created_by: String(params[8]),
            updated_at: new Date().toISOString(),
          };
          target.agents.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }

        if (sql.includes("FROM agents WHERE id = $1 AND tenant_id = $2")) {
          const rows = target.agents.filter(
            (a) => a.id === params[0] && a.tenant_id === params[1]
          );
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }

        if (sql.includes("FROM agents WHERE tenant_id = $1")) {
          const rows = target.agents.filter((a) => a.tenant_id === params[0]);
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }

        return { rows: [] as T[], rowCount: 0 } as QueryResult<T>;
      },
    };
  }

  const db: DbExecutor = {
    ...makeQueryClient(state),
    async withTransaction<T>(fn: (client: DbClient) => Promise<T>): Promise<T> {
      const snapshot: InMemoryState = structuredClone(state);
      try {
        const result = await fn(makeQueryClient(snapshot));
        Object.assign(state, snapshot);
        return result;
      } catch (err) {
        // Rollback by discarding snapshot
        throw err;
      }
    },
    async healthCheck(): Promise<boolean> {
      return options.dbHealthy ?? true;
    },
    async close(): Promise<void> {},
  };

  return { db, state };
}

describe("AgentSphere API Integration Tests", () => {
  it("returns /health and /ready envelopes", async () => {
    const { db } = createFakeDb({ dbHealthy: true });
    const app = createApp(db);

    const health = await request(app).get("/health");
    expect(health.status).toBe(200);
    expect(health.body.data.status).toBe("ok");
    expect(health.body.requestId).toBeTruthy();

    const ready = await request(app).get("/ready");
    expect(ready.status).toBe(200);
    expect(ready.body.data.database).toBe("ready");
  });

  it("returns 503 on /ready when database check fails", async () => {
    const { db } = createFakeDb({ dbHealthy: false });
    const app = createApp(db);

    const ready = await request(app).get("/ready");
    expect(ready.status).toBe(503);
    expect(ready.body.error.code).toBe("DATABASE_UNAVAILABLE");
  });

  it("handles signup, login, /me, and invalid input (400)", async () => {
    const { db } = createFakeDb();
    const app = createApp(db);

    const badSignup = await request(app)
      .post("/api/v1/auth/signup")
      .send({ email: "not-an-email", password: "123" });
    expect(badSignup.status).toBe(400);
    expect(badSignup.body.error.code).toBe("VALIDATION_ERROR");

    const signup = await request(app).post("/api/v1/auth/signup").send({
      name: "Maya Lin",
      organizationName: "Acme AI",
      email: "maya@acme.ai",
      password: "Password123",
      role: "org_owner",
    });
    expect(signup.status).toBe(201);
    expect(signup.body.data.accessToken).toBeTruthy();
    expect(signup.body.data.user.role).toBe("org_owner");

    const login = await request(app).post("/api/v1/auth/login").send({
      email: "maya@acme.ai",
      password: "Password123",
    });
    expect(login.status).toBe(200);
    expect(login.body.data.accessToken).toBeTruthy();

    const me = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${login.body.data.accessToken}`);
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe("maya@acme.ai");
  });

  it("enforces 401 unauthorized, 403 RBAC, and cross-tenant isolation", async () => {
    const { db } = createFakeDb();
    const app = createApp(db);

    const unauth = await request(app).get("/api/v1/agents");
    expect(unauth.status).toBe(401);

    // Tenant A: org_owner
    const signupA = await request(app).post("/api/v1/auth/signup").send({
      name: "Owner A",
      organizationName: "Tenant A",
      email: "ownera@tenanta.io",
      password: "Password123",
      role: "org_owner",
    });
    const tokenA = signupA.body.data.accessToken as string;
    const tenantAId = signupA.body.data.tenants[0].id as string;

    const createAgentA = await request(app)
      .post("/api/v1/agents")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({
        name: "Alpha Agent",
        description: "Tenant A internal agent",
        systemPrompt: "Assist Tenant A users.",
        model: "gpt-4o",
      });
    expect(createAgentA.status).toBe(201);
    const agentAId = createAgentA.body.data.id as string;

    // Tenant B: auditor (cannot create agents -> 403, cannot access Tenant A -> 403/404)
    const signupB = await request(app).post("/api/v1/auth/signup").send({
      name: "Auditor B",
      organizationName: "Tenant B",
      email: "auditor@tenantb.io",
      password: "Password123",
      role: "auditor",
    });
    const tokenB = signupB.body.data.accessToken as string;

    const rbacDenied = await request(app)
      .post("/api/v1/agents")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({
        name: "Blocked Agent",
        description: "Should be blocked by RBAC",
        systemPrompt: "Blocked.",
        model: "gpt-4o",
      });
    expect(rbacDenied.status).toBe(403);

    const crossTenantHeader = await request(app)
      .get("/api/v1/agents")
      .set("Authorization", `Bearer ${tokenB}`)
      .set("x-tenant-id", tenantAId);
    expect(crossTenantHeader.status).toBe(403);

    const crossTenantResource = await request(app)
      .get(`/api/v1/agents/${agentAId}`)
      .set("Authorization", `Bearer ${tokenB}`);
    expect(crossTenantResource.status).toBe(404);
  });

  it("rolls back transaction when signup fails mid-transaction without leaking stack trace", async () => {
    const { db, state } = createFakeDb({ failAuditInsert: true });
    const app = createApp(db);

    const res = await request(app).post("/api/v1/auth/signup").send({
      name: "Rollback User",
      organizationName: "Rollback Org",
      email: "rollback@org.io",
      password: "Password123",
      role: "org_owner",
    });

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe("INTERNAL_SERVER_ERROR");
    expect(res.body.error.message).toBe("An unexpected internal error occurred.");
    expect(res.body.error.stack).toBeUndefined();
    expect(state.tenants.length).toBe(0);
    expect(state.users.length).toBe(0);
    expect(state.memberships.length).toBe(0);
  });
});
