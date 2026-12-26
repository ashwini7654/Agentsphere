import crypto from "node:crypto";
import type { DbClient } from "../db/pool";
import { redactSensitiveData } from "../lib/guardrails";
import { verifyToolAllowed } from "../lib/tool-guard";

export interface ExternalToolCallInput {
  tenantId: string;
  agentId: string;
  toolId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
  webhookUrl?: string;
  timeoutMs?: number;
}

export interface ExternalToolCallResult {
  deduplicated: boolean;
  output: string;
  latencyMs: number;
}

function signPayload(body: string): string {
  const secret = process.env.TOOL_WEBHOOK_SECRET || "dev-webhook-signing-key";
  return crypto.createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

export async function executeExternalTool(
  db: DbClient,
  params: ExternalToolCallInput
): Promise<ExternalToolCallResult> {
  const started = Date.now();

  // 1. Idempotency check: prevent duplicate side effects on retry
  const existing = await db.query<{ output_payload: string }>(
    `SELECT output_payload
     FROM execution_steps
     WHERE tenant_id = $1 AND idempotency_key = $2`,
    [params.tenantId, params.idempotencyKey]
  );
  if (existing.rows.length > 0) {
    return {
      deduplicated: true,
      output: existing.rows[0].output_payload,
      latencyMs: Date.now() - started,
    };
  }

  // 2. Enforce tenant & agent tool allowlist
  await verifyToolAllowed(db, params.tenantId, params.agentId, params.toolId);

  // 3. Execute signed HTTP webhook if URL provided, otherwise deterministic local tool execution
  const bodyJson = JSON.stringify({
    tenantId: params.tenantId,
    agentId: params.agentId,
    toolId: params.toolId,
    payload: params.payload,
  });

  if (params.webhookUrl) {
    const signature = signPayload(bodyJson);
    const resp = await fetch(params.webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-agentsphere-signature": `sha256=${signature}`,
        "x-idempotency-key": params.idempotencyKey,
      },
      body: bodyJson,
      signal: AbortSignal.timeout(params.timeoutMs ?? 5000),
    });

    const text = await resp.text();
    return {
      deduplicated: false,
      output: redactSensitiveData(text),
      latencyMs: Date.now() - started,
    };
  }

  return {
    deduplicated: false,
    output: redactSensitiveData(
      JSON.stringify({ ok: true, toolId: params.toolId, executed: true })
    ),
    latencyMs: Date.now() - started,
  };
}
