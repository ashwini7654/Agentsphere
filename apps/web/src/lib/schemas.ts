import { z } from "zod";
import { USER_ROLES, WORKFLOW_STEP_TYPES } from "@agentsphere/shared";

export const loginSchema = z.object({
  email: z.string().trim().email("Please enter a valid work email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long."),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const signupSchema = z.object({
  name: z.string().trim().min(2, "Full name must be at least 2 characters."),
  organizationName: z
    .string()
    .trim()
    .min(2, "Organization name must be at least 2 characters."),
  email: z.string().trim().email("Please enter a valid work email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .regex(/[A-Z]/, "Password must include at least one uppercase letter.")
    .regex(/[0-9]/, "Password must include at least one number."),
  role: z.enum(USER_ROLES, {
    errorMap: () => ({ message: "Please select a valid role." }),
  }),
});

export type SignupFormValues = z.infer<typeof signupSchema>;

export const agentBuilderSchema = z.object({
  name: z.string().trim().min(2, "Agent name is required (min 2 chars)."),
  description: z
    .string()
    .trim()
    .min(10, "Provide a brief description (min 10 chars)."),
  systemPrompt: z
    .string()
    .trim()
    .min(10, "System prompt must be at least 10 characters."),
  model: z.string().min(1, "Select a foundation model."),
  temperature: z.coerce
    .number()
    .min(0, "Temperature must be >= 0")
    .max(2, "Temperature must be <= 2"),
  maxSteps: z.coerce
    .number()
    .int()
    .min(1, "Max steps must be at least 1")
    .max(50, "Max steps cannot exceed 50"),
  tools: z.array(z.string()),
  knowledgeSources: z.array(z.string()),
});

export type AgentBuilderValues = z.infer<typeof agentBuilderSchema>;

export const workflowStepSchema = z.object({
  type: z.enum(WORKFLOW_STEP_TYPES),
  name: z.string().trim().min(2, "Step name is required."),
});

export const approvalRejectSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(5, "Please provide a clear rejection reason (min 5 characters)."),
});

export type ApprovalRejectValues = z.infer<typeof approvalRejectSchema>;
