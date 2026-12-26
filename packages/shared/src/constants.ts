export const APP_NAME = "AgentSphere";
export const DEFAULT_WEB_PORT = 3000;
export const DEFAULT_API_PORT = 4000;
export const DEFAULT_AI_ENGINE_PORT = 8000;

export const USER_ROLES = [
  "org_owner",
  "ai_builder",
  "workflow_operator",
  "auditor",
  "platform_admin",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const ROLE_LABELS: Record<UserRole, string> = {
  org_owner: "Organization Owner",
  ai_builder: "AI Builder",
  workflow_operator: "Workflow Operator",
  auditor: "Auditor",
  platform_admin: "Platform Admin",
};

export const WORKFLOW_STEP_TYPES = [
  "LLM",
  "Tool",
  "Retrieval",
  "Human Approval",
  "Condition",
] as const;

export type WorkflowStepType = (typeof WORKFLOW_STEP_TYPES)[number];
