import crypto from "node:crypto";
import request from "supertest";
import { describe, expect, it } from "vitest";
import type { QueryResult, QueryResultRow } from "pg";
import { createApp } from "../app";
import type { DbClient, DbExecutor } from "../db/pool";

interface OrchState {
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
  tools: Array<{
    id: string;
    tenant_id: string;
    name: string;
    description: string;
    json_schema: Record<string, unknown>;
    enabled_for_tenant: boolean;
    secret_id: string | null;
  }>;
  agent_tool_permissions: Array<{
    id: string;
    tenant_id: string;
    agent_id: string;
    tool_id: string;
    allowed: boolean;
  }>;
  executions: Array<{
    id: string;
    tenant_id: string;
    agent_id: string;
    workflow_id: string | null;
    status: string;
    total_latency_ms: number;
    total_tokens: number;
    total_cost_usd: number;
    started_at: string;
    completed_at: string | null;
  }>;
  execution_steps: Array<{
    id: string;
    tenant_id: string;
    execution_id: string;
    step_order: number;
    step_name: string;
    step_type: string;
    input_payload: string;
    tool_call: string | null;
    output_payload: string;
    latency_ms: number;
    tokens: number;
    cost_usd: number;
    status: string;
    idempotency_key: string | null;
  }>;
  approval_events: Array<{
    id: string;
    tenant_id: string;
    execution_id: string;
    agent_name: string;
    action_summary: string;
    risk_level: string;
    status: string;
    reason: string | null;
    created_at: string;
    decided_at: string | null;
  }>;
  token_usage_ledger: Array<{ id: string; tenant_id: string; total_tokens: number; cost_usd: number }>;
  audit_logs: Array<{ id: string; tenant_id: string; action: string }>;
}

function createOrchDb(): { db: DbExecutor; state: OrchState } {
  const state: OrchState = {
    tenants: [],
    users: [],
    memberships: [],
    agents: [],
    tools: [],
    agent_tool_permissions: [],
    executions: [],
    execution_steps: [],
    approval_events: [],
    token_usage_ledger: [],
    audit_logs: [],
  };

  function client(target: OrchState): DbClient {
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
        if (sql.startsWith("INSERT INTO audit_logs")) {
          const row = { id: crypto.randomUUID(), tenant_id: String(params[0]), action: "logged" };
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
        if (sql.startsWith("SELECT id, name, model, system_prompt, temperature, max_steps FROM agents")) {
          const rows = target.agents.filter(
            (a) => a.id === params[0] && a.tenant_id === params[1]
          );
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }
        if (sql.startsWith("INSERT INTO tool_definitions")) {
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            name: String(params[1]),
            description: String(params[2]),
            json_schema: JSON.parse(String(params[3])),
            enabled_for_tenant: Boolean(params[4]),
            secret_id: null,
          };
          target.tools.push(row);
          return { rows: [{ ...row, schema: row.json_schema }] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }
        if (sql.startsWith("SELECT id, enabled_for_tenant FROM tool_definitions")) {
          const rows = target.tools.filter(
            (t) => t.id === params[0] && t.tenant_id === params[1]
          );
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }
        if (sql.startsWith("INSERT INTO agent_tool_permissions")) {
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            agent_id: String(params[1]),
            tool_id: String(params[2]),
            allowed: Boolean(params[3]),
          };
          target.agent_tool_permissions.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }
        if (sql.includes("FROM agent_tool_permissions WHERE tenant_id = $1 AND agent_id = $2 AND tool_id = $3")) {
          const rows = target.agent_tool_permissions.filter(
            (p) => p.tenant_id === params[0] && p.agent_id === params[1] && p.tool_id === params[2]
          );
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }
        if (sql.includes("COALESCE(SUM(l.total_tokens), 0) AS tokens_used")) {
          return {
            rows: [{ tokens_used: "0", monthly_token_quota: "5000000" }] as unknown as T[],
            rowCount: 1,
          } as QueryResult<T>;
        }
        if (sql.startsWith("INSERT INTO executions")) {
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            agent_id: String(params[1]),
            workflow_id: (params[2] as string | null) ?? null,
            status: "queued",
            total_latency_ms: 0,
            total_tokens: 0,
            total_cost_usd: 0,
            started_at: new Date().toISOString(),
            completed_at: null,
          };
          target.executions.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }
        if (sql.startsWith("UPDATE executions SET status = 'running'")) {
          const ex = target.executions.find((e) => e.id === params[0] && e.tenant_id === params[1]);
          if (ex) ex.status = "running";
          return { rows: [] as T[], rowCount: ex ? 1 : 0 } as QueryResult<T>;
        }
        if (sql.startsWith("UPDATE executions SET status = $3, total_latency_ms = $4")) {
          const ex = target.executions.find((e) => e.id === params[0] && e.tenant_id === params[1]);
          if (ex) {
            ex.status = String(params[2]);
            ex.total_latency_ms = Number(params[3]);
            ex.total_tokens = Number(params[4]);
            ex.total_cost_usd = Number(params[5]);
          }
          return { rows: [] as T[], rowCount: ex ? 1 : 0 } as QueryResult<T>;
        }
        if (sql.startsWith("UPDATE executions SET status = $3, completed_at = NOW()")) {
          const ex = target.executions.find((e) => e.id === params[0] && e.tenant_id === params[1]);
          if (ex) {
            ex.status = String(params[2]);
            ex.completed_at = new Date().toISOString();
          }
          return { rows: [] as T[], rowCount: ex ? 1 : 0 } as QueryResult<T>;
        }
        if (sql.startsWith("UPDATE executions SET status = 'cancelled'")) {
          const ex = target.executions.find((e) => e.id === params[0] && e.tenant_id === params[1]);
          if (!ex) return { rows: [] as T[], rowCount: 0 } as QueryResult<T>;
          ex.status = "cancelled";
          ex.completed_at = new Date().toISOString();
          return { rows: [ex] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }
        if (sql.startsWith("SELECT id, status FROM executions WHERE id = $1 AND tenant_id = $2")) {
          const rows = target.executions.filter(
            (e) => e.id === params[0] && e.tenant_id === params[1]
          );
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }
        if (sql.includes("FROM executions e LEFT JOIN agents a")) {
          const rows = target.executions
            .filter((e) => e.id === params[0] && e.tenant_id === params[1])
            .map((e) => ({ ...e, agent_name: "Test Agent" }));
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }
        if (sql.startsWith("SELECT output_payload FROM execution_steps WHERE tenant_id = $1 AND idempotency_key = $2")) {
          const rows = target.execution_steps.filter(
            (s) => s.tenant_id === params[0] && s.idempotency_key === params[1]
          );
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }
        if (sql.startsWith("INSERT INTO execution_steps")) {
          const hasTool = sql.includes("tool_call");
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            execution_id: String(params[1]),
            step_order: Number(params[2]),
            step_name: String(params[3]),
            step_type: hasTool ? "Tool" : "LLM",
            input_payload: String(params[4]),
            tool_call: hasTool ? String(params[5]) : null,
            output_payload: hasTool ? String(params[6]) : String(params[5]),
            latency_ms: hasTool ? Number(params[7]) : Number(params[6]),
            tokens: hasTool ? 0 : Number(params[7]),
            cost_usd: hasTool ? 0 : Number(params[8]),
            status: "success",
            idempotency_key: hasTool ? (params[8] as string | null) ?? null : null,
          };
          target.execution_steps.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }
        if (sql.includes("FROM execution_steps WHERE execution_id = $1 AND tenant_id = $2")) {
          const rows = target.execution_steps.filter(
            (s) => s.execution_id === params[0] && s.tenant_id === params[1]
          );
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }
        if (sql.startsWith("INSERT INTO approval_events")) {
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            execution_id: String(params[1]),
            agent_name: String(params[2]),
            action_summary: String(params[3]),
            risk_level: "high",
            status: "pending",
            reason: null,
            created_at: new Date().toISOString(),
            decided_at: null,
          };
          target.approval_events.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }
        if (sql.startsWith("SELECT id, execution_id, status FROM approval_events")) {
          const rows = target.approval_events.filter(
            (a) => a.id === params[0] && a.tenant_id === params[1]
          );
          return { rows: rows as unknown as T[], rowCount: rows.length } as QueryResult<T>;
        }
        if (sql.startsWith("UPDATE approval_events")) {
          const ap = target.approval_events.find(
            (a) => a.id === params[0] && a.tenant_id === params[1]
          );
          if (ap) {
            ap.status = String(params[2]);
            ap.reason = (params[3] as string | null) ?? null;
            ap.decided_at = new Date().toISOString();
          }
          return { rows: ap ? ([ap] as unknown as T[]) : ([] as T[]), rowCount: ap ? 1 : 0 } as QueryResult<T>;
        }
        if (sql.startsWith("INSERT INTO token_usage_ledger")) {
          const row = {
            id: crypto.randomUUID(),
            tenant_id: String(params[0]),
            total_tokens: Number(params[5]),
            cost_usd: Number(params[6]),
          };
          target.token_usage_ledger.push(row);
          return { rows: [row] as unknown as T[], rowCount: 1 } as QueryResult<T>;
        }

        return { rows: [] as T[], rowCount: 0 } as QueryResult<T>;
      },
    };
  }

  const db: DbExecutor = {
    ...client(state),
    async withTransaction<T>(fn: (tx: DbClient) => Promise<T>): Promise<T> {
      const snapshot = structuredClone(state);
      const result = await fn(client(snapshot));
      Object.assign(state, snapshot);
      return result;
    },
    async healthCheck(): Promise<boolean> {
      return true;
    },
    async close(): Promise<void> {},
  };

  return { db, state };
}

async function setupAgentAndTool(app: ReturnType<typeof createApp>) {
  const signup = await request(app).post("/api/v1/auth/signup").send({
    name: "Orch Owner",
    organizationName: "OrchOrg",
    email: `orch-${Date.now()}@org.io`,
    password: "Password123",
    role: "org_owner",
  });
  const token = signup.body.data.accessToken as string;

  const agentRes = await request(app)
    .post("/api/v1/agents")
    .set("Authorization", `Bearer ${token}`)
    .send({
      name: "Orchestrator Agent",
      description: "Multi-step test agent",
      systemPrompt: "Execute steps safely.",
      model: "gpt-4o-mini",
      maxSteps: 5,
    });
  const agentId = agentRes.body.data.id as string;

  const toolRes = await request(app)
    .post("/api/v1/tools")
    .set("Authorization", `Bearer ${token}`)
    .send({ name: "crm_sync", description: "Sync CRM record" });
  const toolId = toolRes.body.data.id as string;

  await request(app)
    .post("/api/v1/tools/permissions")
    .set("Authorization", `Bearer ${token}`)
    .send({ agentId, toolId, allowed: true });

  return { token, agentId, toolId };
}

describe("Bounded Agent Orchestration Engine", () => {
  it("runs multi-step execution trace with provider fallback and idempotent tool deduplication", async () => {
    const { db, state } = createOrchDb();
    const app = createApp(db);
    const { token, agentId, toolId } = await setupAgentAndTool(app);

    const exec1 = await request(app)
      .post("/api/v1/executions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        agentId,
        toolId,
        idempotencyKey: "idem-crm-1",
        input: "Sync customer account and summarize.",
      });

    expect(exec1.status).toBe(201);
    expect(exec1.body.data.status).toBe("completed");
    expect(exec1.body.data.steps_executed).toBe(2);
    expect(exec1.body.data.total_tokens).toBeGreaterThan(0);

    // Duplicate tool call with same idempotencyKey deduplicates without error
    const exec2 = await request(app)
      .post("/api/v1/executions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        agentId,
        toolId,
        idempotencyKey: "idem-crm-1",
        input: "Retry sync customer account.",
      });
    expect(exec2.status).toBe(201);
    expect(exec2.body.data.status).toBe("completed");
    const nonNullIdemKeys = state.execution_steps.filter((s) => s.idempotency_key === "idem-crm-1");
    expect(nonNullIdemKeys).toHaveLength(1);
  });

  it("pauses for HITL approval and resumes on approve or fails on reject", async () => {
    const { db } = createOrchDb();
    const app = createApp(db);
    const { token, agentId } = await setupAgentAndTool(app);

    // Approve path
    const paused1 = await request(app)
      .post("/api/v1/executions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        agentId,
        requiresApproval: true,
        input: "Perform sensitive action",
      });
    expect(paused1.status).toBe(201);
    expect(paused1.body.data.status).toBe("awaiting_approval");
    const approval1Id = paused1.body.data.approval_id as string;

    const approved = await request(app)
      .post(`/api/v1/approvals/${approval1Id}/decision`)
      .set("Authorization", `Bearer ${token}`)
      .send({ decision: "approved" });
    expect(approved.status).toBe(200);
    expect(approved.body.data.execution_status).toBe("completed");

    // Reject path
    const paused2 = await request(app)
      .post("/api/v1/executions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        agentId,
        requiresApproval: true,
        input: "Perform another sensitive action",
      });
    const approval2Id = paused2.body.data.approval_id as string;

    const rejected = await request(app)
      .post(`/api/v1/approvals/${approval2Id}/decision`)
      .set("Authorization", `Bearer ${token}`)
      .send({ decision: "rejected", reason: "Policy violation" });
    expect(rejected.status).toBe(200);
    expect(rejected.body.data.execution_status).toBe("failed");
  });

  it("cancels an awaiting_approval execution and enforces maxSteps limit", async () => {
    const { db } = createOrchDb();
    const app = createApp(db);
    const { token, agentId } = await setupAgentAndTool(app);

    const paused = await request(app)
      .post("/api/v1/executions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        agentId,
        requiresApproval: true,
        input: "Action to cancel",
      });
    const execId = paused.body.data.id as string;

    const cancelRes = await request(app)
      .post(`/api/v1/executions/${execId}/cancel`)
      .set("Authorization", `Bearer ${token}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe("cancelled");

    // Max-step limit stop: 2 planned steps with maxSteps = 1
    const bounded = await request(app)
      .post("/api/v1/executions")
      .set("Authorization", `Bearer ${token}`)
      .send({
        agentId,
        maxSteps: 1,
        input: "Bounded test",
        plannedSteps: [
          { type: "LLM", name: "Step 1" },
          { type: "LLM", name: "Step 2" },
        ],
      });
    expect(bounded.status).toBe(201);
    expect(bounded.body.data.status).toBe("failed");
    expect(bounded.body.data.steps_executed).toBe(1);
  });
});
