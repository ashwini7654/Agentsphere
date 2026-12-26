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

  const mergedHeaders: Record<string, string> = {
    "Content-Type": "application/json",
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
        error?: string;
        code?: string;
      };
      if (typeof payload.message === "string" && payload.message.trim()) {
        safeMessage = payload.message;
      } else if (typeof payload.error === "string" && payload.error.trim()) {
        safeMessage = payload.error;
      }
      if (typeof payload.code === "string") {
        code = payload.code;
      }
    } catch {
      // Ignore unparseable error bodies and keep sanitized message
    }
    throw new ApiClientError(safeMessage, response.status, code);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const apiClient = {
  auth: {
    login: (values: LoginFormValues) =>
      request<AuthSession>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify(values),
      }),
    signup: (values: SignupFormValues) =>
      request<AuthSession>("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify(values),
      }),
  },
  dashboard: {
    getKpis: (token?: string | null, tenantId?: string | null) =>
      request<DashboardKPI>("/api/dashboard/kpis", { token, tenantId }),
    getUsageSeries: (token?: string | null, tenantId?: string | null) =>
      request<UsagePoint[]>("/api/dashboard/usage", { token, tenantId }),
  },
  agents: {
    list: (token?: string | null, tenantId?: string | null) =>
      request<AgentConfig[]>("/api/agents", { token, tenantId }),
    create: (
      values: AgentBuilderValues,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<AgentConfig>("/api/agents", {
        method: "POST",
        body: JSON.stringify(values),
        token,
        tenantId,
      }),
  },
  prompts: {
    list: (token?: string | null, tenantId?: string | null) =>
      request<PromptVersion[]>("/api/prompts", { token, tenantId }),
    promote: (
      versionId: string,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<PromptVersion>(`/api/prompts/${versionId}/promote`, {
        method: "POST",
        token,
        tenantId,
      }),
  },
  workflows: {
    list: (token?: string | null, tenantId?: string | null) =>
      request<WorkflowDefinition[]>("/api/workflows", { token, tenantId }),
    save: (
      workflow: WorkflowDefinition,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<WorkflowDefinition>("/api/workflows", {
        method: "POST",
        body: JSON.stringify(workflow),
        token,
        tenantId,
      }),
  },
  knowledge: {
    list: (token?: string | null, tenantId?: string | null) =>
      request<KnowledgeDocument[]>("/api/knowledge", { token, tenantId }),
    reindex: (docId: string, token?: string | null, tenantId?: string | null) =>
      request<KnowledgeDocument>(`/api/knowledge/${docId}/reindex`, {
        method: "POST",
        token,
        tenantId,
      }),
  },
  tools: {
    list: (token?: string | null, tenantId?: string | null) =>
      request<ToolDefinition[]>("/api/tools", { token, tenantId }),
    toggleTenant: (
      toolId: string,
      enabled: boolean,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<ToolDefinition>(`/api/tools/${toolId}/toggle`, {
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
      request<ToolDefinition>(`/api/tools/${toolId}/secret`, {
        method: "PATCH",
        body: JSON.stringify({ secretValue }),
        token,
        tenantId,
      }),
  },
  executions: {
    list: (token?: string | null, tenantId?: string | null) =>
      request<ExecutionTrace[]>("/api/executions", { token, tenantId }),
  },
  approvals: {
    list: (token?: string | null, tenantId?: string | null) =>
      request<ApprovalRequest[]>("/api/approvals", { token, tenantId }),
    decide: (
      approvalId: string,
      decision: "approved" | "rejected",
      reason?: string,
      token?: string | null,
      tenantId?: string | null
    ) =>
      request<ApprovalRequest>(`/api/approvals/${approvalId}/decision`, {
        method: "POST",
        body: JSON.stringify({ decision, reason }),
        token,
        tenantId,
      }),
  },
  usage: {
    getSummary: (token?: string | null, tenantId?: string | null) =>
      request<UsageSummary>("/api/usage/summary", { token, tenantId }),
  },
};
