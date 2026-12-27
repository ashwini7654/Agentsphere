import type {
  AgentConfig,
  ApprovalRequest,
  AuthSession,
  DashboardKPI,
  ExecutionTrace,
  KnowledgeDocument,
  PromptVersion,
  ToolDefinition,
  UsagePoint,
  UsageSummary,
  WorkflowDefinition,
} from "@agentsphere/shared";
import type {
  AgentBuilderValues,
  LoginFormValues,
  SignupFormValues,
} from "./schemas";

const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") ||
  "http://localhost:4000";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 500, code = "API_ERROR") {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

interface RequestOptions extends RequestInit {
  token?: string | null;
  tenantId?: string | null;
}

async function request<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const { token, tenantId, headers, ...init } = options;

  const isFormData = typeof FormData !== "undefined" && init.body instanceof FormData;
  const mergedHeaders: Record<string, string> = {
    ...(isFormData ? {} : { "Content-Type": "application/json" }),
    ...(headers as Record<string, string> | undefined),
  };

  if (token) {
    mergedHeaders.Authorization = `Bearer ${token}`;
  }
  if (tenantId) {
    mergedHeaders["x-tenant-id"] = tenantId;
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiClientError(
      "Unable to reach the AgentSphere API service. Please verify the backend is running and try again.",
      0,
      "NETWORK_ERROR"
    );
  }

  if (!response.ok) {
    let safeMessage = `Request failed with status ${response.status}.`;
    let code = "HTTP_ERROR";
    try {
      const payload = (await response.json()) as {
        message?: string;
        error?: string | { code?: string; message?: string };
        code?: string;
      };
      if (typeof payload.error === "object" && payload.error !== null) {
        if (payload.error.message) safeMessage = payload.error.message;
        if (payload.error.code) code = payload.error.code;
      } else {
        if (typeof payload.message === "string" && payload.message.trim()) {
          safeMessage = payload.message;
        } else if (typeof payload.error === "string" && payload.error.trim()) {
          safeMessage = payload.error;
        }
        if (typeof payload.code === "string") {
          code = payload.code;
        }
      }
    } catch {
      // Ignore unparseable error bodies and keep sanitized message
    }
    throw new ApiClientError(safeMessage, response.status, code);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const json = (await response.json()) as { data?: T } | T;
  if (json && typeof json === "object" && "data" in json && json.data !== undefined) {
    return json.data;
  }
  return json as T;
}

export const apiClient = {
  auth: {
    login: async (values: LoginFormValues): Promise<AuthSession> => {
      const raw = await request<{
        accessToken: string;
        user: AuthSession["user"];
        tenants: AuthSession["tenants"];
      }>("/api/v1/auth/login", {
        method: "POST",
        body: JSON.stringify(values),
      });
      return { token: raw.accessToken, user: raw.user, tenants: raw.tenants };
    },
    signup: async (values: SignupFormValues): Promise<AuthSession> => {
      const raw = await request<{
        accessToken: string;
        user: AuthSession["user"];
        tenants: AuthSession["tenants"];
      }>("/api/v1/auth/signup", {
        method: "POST",
        body: JSON.stringify(values),
      });
      return { token: raw.accessToken, user: raw.user, tenants: raw.tenants };
    },
  },
  dashboard: {
    getKpis: (token?: string | null, tenantId?: string | null) =>
      request<DashboardKPI>("/api/v1/dashboard/kpis", { token, tenantId }),
    getUsageSeries: (token?: string | null, tenantId?: string | null) =>
      request<UsagePoint[]>("/api/v1/dashboard/usage", { token, tenantId }),
  },
  agents: {
    list: async (token?: string | null, tenantId?: string | null) => {
      const rows = await request<Array<Record<string, unknown>>>(
        "/api/v1/agents",
        { token, tenantId }
      );
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        description: String(r.description ?? ""),
        systemPrompt: String(r.system_prompt ?? r.systemPrompt ?? ""),
        model: String(r.model ?? "gpt-4o"),
        temperature: Number(r.temperature ?? 0.3),
        maxSteps: Number(r.max_steps ?? r.maxSteps ?? 10),
        tools: Array.isArray(r.tools) ? (r.tools as string[]) : [],
        knowledgeSources: Array.isArray(r.knowledgeSources)
          ? (r.knowledgeSources as string[])
          : [],
        status: (r.status as AgentConfig["status"]) ?? "draft",
        updatedAt: String(r.updated_at ?? r.updatedAt ?? ""),
      }));
    },
    create: (
      values: AgentBuilderValues,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<AgentConfig>("/api/v1/agents", {
        method: "POST",
        body: JSON.stringify(values),
        token,
        tenantId,
      }),
  },
  prompts: {
    list: async (token?: string | null, tenantId?: string | null) => {
      const rows = await request<Array<Record<string, unknown>>>(
        "/api/v1/prompts",
        { token, tenantId }
      );
      return rows.map((r) => ({
        id: String(r.id),
        promptId: String(r.id),
        name: String(r.name),
        version: String(r.version),
        content: String(r.content),
        isProduction: Boolean(r.is_production ?? r.isProduction),
        author: String(r.author ?? "System"),
        createdAt: String(r.created_at ?? r.createdAt ?? ""),
      })) satisfies PromptVersion[];
    },
    promote: (
      versionId: string,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<PromptVersion>(`/api/v1/prompts/${versionId}/promote`, {
        method: "POST",
        token,
        tenantId,
      }),
  },
  workflows: {
    list: (token?: string | null, tenantId?: string | null) =>
      request<WorkflowDefinition[]>("/api/v1/workflows", { token, tenantId }),
    save: (
      workflow: WorkflowDefinition,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<WorkflowDefinition>("/api/v1/workflows", {
        method: "POST",
        body: JSON.stringify(workflow),
        token,
        tenantId,
      }),
  },
  knowledge: {
    list: async (token?: string | null, tenantId?: string | null) => {
      const rows = await request<Array<Record<string, unknown>>>(
        "/api/v1/knowledge",
        { token, tenantId }
      );
      return rows.map((r) => ({
        id: String(r.id),
        filename: String(r.filename),
        sizeBytes: Number(r.size_bytes ?? r.sizeBytes ?? 0),
        status: (r.status as KnowledgeDocument["status"]) ?? "processing",
        chunkCount: Number(r.chunk_count ?? r.chunkCount ?? 0),
        updatedAt: String(r.updated_at ?? r.updatedAt ?? ""),
        sampleChunks: Array.isArray(r.sampleChunks)
          ? (r.sampleChunks as string[])
          : [],
      }));
    },
    upload: async (
      file: File,
      token?: string | null,
      tenantId?: string | null
    ): Promise<KnowledgeDocument> => {
      const form = new FormData();
      form.append("file", file);
      const r = await request<Record<string, unknown>>(
        "/api/v1/knowledge/upload",
        {
          method: "POST",
          body: form,
          token,
          tenantId,
        }
      );
      return {
        id: String(r.id),
        filename: String(r.filename),
        sizeBytes: Number(r.size_bytes ?? r.sizeBytes ?? file.size),
        status: (r.status as KnowledgeDocument["status"]) ?? "processing",
        chunkCount: Number(r.chunk_count ?? r.chunkCount ?? 0),
        updatedAt: String(r.updated_at ?? r.updatedAt ?? ""),
        sampleChunks: [],
      };
    },
    reindex: (docId: string, token?: string | null, tenantId?: string | null) =>
      request<KnowledgeDocument>(`/api/v1/knowledge/${docId}/reindex`, {
        method: "POST",
        token,
        tenantId,
      }),
    getChunks: (
      docId: string,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<Array<{ id: string; text: string }>>(
        `/api/v1/knowledge/${docId}/chunks`,
        { token, tenantId }
      ),
  },
  tools: {
    list: async (token?: string | null, tenantId?: string | null) => {
      const rows = await request<Array<Record<string, unknown>>>(
        "/api/v1/tools",
        { token, tenantId }
      );
      return rows.map((r) => ({
        id: String(r.id),
        name: String(r.name),
        description: String(r.description ?? ""),
        schema: (r.schema as Record<string, unknown>) ?? {},
        enabledForTenant: Boolean(
          r.enabled_for_tenant ?? r.enabledForTenant ?? false
        ),
        hasSecret: Boolean(r.has_secret ?? r.hasSecret ?? false),
        maskedSecret: String(r.masked_secret ?? r.maskedSecret ?? ""),
      })) satisfies ToolDefinition[];
    },
    toggleTenant: (
      toolId: string,
      enabled: boolean,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<ToolDefinition>(`/api/v1/tools/${toolId}/toggle`, {
        method: "PATCH",
        body: JSON.stringify({ enabledForTenant: enabled }),
        token,
        tenantId,
      }),
    updateSecret: (
      toolId: string,
      secretValue: string,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<ToolDefinition>(`/api/v1/tools/${toolId}/secret`, {
        method: "PATCH",
        body: JSON.stringify({ secretValue }),
        token,
        tenantId,
      }),
  },
  executions: {
    list: async (token?: string | null, tenantId?: string | null) => {
      const rows = await request<Array<Record<string, unknown>>>(
        "/api/v1/executions",
        { token, tenantId }
      );
      return rows.map((r) => ({
        id: String(r.id),
        agentName: String(r.agent_name ?? r.agentName ?? "Agent"),
        status: (r.status as ExecutionTrace["status"]) ?? "running",
        totalLatencyMs: Number(r.total_latency_ms ?? r.totalLatencyMs ?? 0),
        totalTokens: Number(r.total_tokens ?? r.totalTokens ?? 0),
        totalCostUsd: Number(r.total_cost_usd ?? r.totalCostUsd ?? 0),
        startedAt: String(r.started_at ?? r.startedAt ?? ""),
        steps: Array.isArray(r.steps) ? (r.steps as ExecutionTrace["steps"]) : [],
      }));
    },
    cancel: (
      executionId: string,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<{ id: string; status: string }>(
        `/api/v1/executions/${executionId}/cancel`,
        {
          method: "POST",
          token,
          tenantId,
        }
      ),
    stream: async (
      payload: { agentId: string; input: string },
      onDelta: (chunk: string) => void,
      token?: string | null,
      tenantId?: string | null
    ): Promise<void> => {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (tenantId) headers["x-tenant-id"] = tenantId;

      const resp = await fetch(`${API_BASE_URL}/api/v1/executions/stream`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      });
      if (!resp.ok || !resp.body) {
        throw new ApiClientError(
          `Stream failed with status ${resp.status}.`,
          resp.status
        );
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          try {
            const parsed = JSON.parse(trimmed.slice(5).trim()) as {
              type?: string;
              content?: string;
            };
            if (parsed.type === "delta" && parsed.content) {
              onDelta(parsed.content);
            }
          } catch {
            // Ignore malformed keepalive chunks
          }
        }
      }
    },
  },
  approvals: {
    list: async (token?: string | null, tenantId?: string | null) => {
      const rows = await request<Array<Record<string, unknown>>>(
        "/api/v1/approvals",
        { token, tenantId }
      );
      return rows.map((r) => ({
        id: String(r.id),
        executionId: String(r.execution_id ?? r.executionId ?? ""),
        agentName: String(r.agent_name ?? r.agentName ?? "Agent"),
        actionSummary: String(r.action_summary ?? r.actionSummary ?? ""),
        requestedBy: String(r.requested_by ?? r.requestedBy ?? "Operator"),
        riskLevel: (r.risk_level as ApprovalRequest["riskLevel"]) ?? "medium",
        status: (r.status as ApprovalRequest["status"]) ?? "pending",
        createdAt: String(r.created_at ?? r.createdAt ?? ""),
        reason: r.reason ? String(r.reason) : undefined,
      }));
    },
    decide: (
      approvalId: string,
      decision: "approved" | "rejected",
      reason?: string,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<ApprovalRequest>(`/api/v1/approvals/${approvalId}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision, reason }),
        token,
        tenantId,
      }),
  },
  usage: {
    getSummary: async (token?: string | null, tenantId?: string | null) => {
      const r = await request<Record<string, unknown> | null>(
        "/api/v1/usage/summary",
        { token, tenantId }
      );
      if (!r) {
        return {
          planName: "Starter",
          monthlyTokenQuota: 5000000,
          tokensUsed: 0,
          monthlyExecutionQuota: 25000,
          executionsUsed: 0,
          estimatedSpendUsd: 0,
        } satisfies UsageSummary;
      }
      return {
        planName: (r.plan_name as UsageSummary["planName"]) ?? "Starter",
        monthlyTokenQuota: Number(r.monthly_token_quota ?? 5000000),
        tokensUsed: Number(r.tokens_used ?? 0),
        monthlyExecutionQuota: Number(r.monthly_execution_quota ?? 25000),
        executionsUsed: Number(r.executions_used ?? 0),
        estimatedSpendUsd: Number(r.estimated_spend_usd ?? 0),
      };
    },
    selectPlan: (
      targetPlan: "Starter" | "Growth" | "Enterprise",
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<{
        targetPlan: string;
        planDetails: {
          name: string;
          monthly_token_quota: number;
          monthly_execution_quota: number;
          price_usd: number;
        } | null;
      }>("/api/v1/usage/billing/simulate", {
        method: "POST",
        body: JSON.stringify({ targetPlan }),
        token,
        tenantId,
      }),
  },
};
