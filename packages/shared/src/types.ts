import type { UserRole, WorkflowStepType } from "./constants";

export type ServiceStatus = "ok" | "degraded" | "down";

export interface HealthResponse {
  service: string;
  status: ServiceStatus;
}

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  plan: "Starter" | "Growth" | "Enterprise";
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  tenantId: string;
}

export interface AuthSession {
  token: string;
  user: UserProfile;
  tenants: Tenant[];
}

export interface DashboardKPI {
  activeAgents: number;
  executionsToday: number;
  tokenCostUsd: number;
  pendingApprovals: number;
}

export interface UsagePoint {
  date: string;
  executions: number;
  tokens: number;
  costUsd: number;
}

export interface AgentConfig {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  model: string;
  temperature: number;
  maxSteps: number;
  tools: string[];
  knowledgeSources: string[];
  status: "active" | "draft" | "paused";
  updatedAt: string;
}

export interface PromptVersion {
  id: string;
  promptId: string;
  name: string;
  version: string;
  content: string;
  isProduction: boolean;
  author: string;
  createdAt: string;
}

export interface WorkflowStep {
  id: string;
  order: number;
  type: WorkflowStepType;
  name: string;
  config: Record<string, string>;
}

export interface WorkflowDefinition {
  id: string;
  name: string;
  description: string;
  steps: WorkflowStep[];
  status: "active" | "draft";
  updatedAt: string;
}

export interface KnowledgeDocument {
  id: string;
  filename: string;
  sizeBytes: number;
  status: "indexed" | "processing" | "failed";
  chunkCount: number;
  updatedAt: string;
  sampleChunks: string[];
}

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  schema: Record<string, unknown>;
  enabledForTenant: boolean;
  hasSecret: boolean;
  maskedSecret: string;
}

export interface ExecutionStepTrace {
  id: string;
  stepName: string;
  type: string;
  input: string;
  toolCall?: string;
  output: string;
  latencyMs: number;
  tokens: number;
  costUsd: number;
  status: "success" | "failed" | "waiting_approval";
}

export interface ExecutionTrace {
  id: string;
  agentName: string;
  workflowName?: string;
  status: "completed" | "failed" | "running" | "waiting_approval";
  totalLatencyMs: number;
  totalTokens: number;
  totalCostUsd: number;
  startedAt: string;
  steps: ExecutionStepTrace[];
}

export interface ApprovalRequest {
  id: string;
  executionId: string;
  agentName: string;
  actionSummary: string;
  requestedBy: string;
  riskLevel: "low" | "medium" | "high";
  status: "pending" | "approved" | "rejected";
  createdAt: string;
  reason?: string;
}

export interface UsageSummary {
  planName: "Starter" | "Growth" | "Enterprise";
  monthlyTokenQuota: number;
  tokensUsed: number;
  monthlyExecutionQuota: number;
  executionsUsed: number;
  estimatedSpendUsd: number;
}
