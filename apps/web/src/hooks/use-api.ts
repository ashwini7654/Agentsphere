"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "@/lib/api-client";
import { useAuth } from "@/components/providers";
import type {
  AgentBuilderValues,
  LoginFormValues,
  SignupFormValues,
} from "@/lib/schemas";
import type { WorkflowDefinition } from "@agentsphere/shared";

export function useLoginMutation() {
  const { setSession } = useAuth();
  return useMutation({
    mutationFn: (values: LoginFormValues) => apiClient.auth.login(values),
    onSuccess: (data) => {
      setSession(data);
    },
  });
}

export function useSignupMutation() {
  const { setSession } = useAuth();
  return useMutation({
    mutationFn: (values: SignupFormValues) => apiClient.auth.signup(values),
    onSuccess: (data) => {
      setSession(data);
    },
  });
}

export function useDashboardKpis() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["dashboard", "kpis", activeTenant?.id],
    queryFn: () =>
      apiClient.dashboard.getKpis(session?.token, activeTenant?.id),
  });
}

export function useDashboardUsage() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["dashboard", "usage", activeTenant?.id],
    queryFn: () =>
      apiClient.dashboard.getUsageSeries(session?.token, activeTenant?.id),
  });
}

export function useAgents() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["agents", activeTenant?.id],
    queryFn: () => apiClient.agents.list(session?.token, activeTenant?.id),
  });
}

export function useCreateAgent() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: AgentBuilderValues) =>
      apiClient.agents.create(values, session?.token, activeTenant?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["agents"] });
    },
  });
}

export function usePrompts() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["prompts", activeTenant?.id],
    queryFn: () => apiClient.prompts.list(session?.token, activeTenant?.id),
  });
}

export function usePromotePrompt() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (versionId: string) =>
      apiClient.prompts.promote(versionId, session?.token, activeTenant?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["prompts"] });
    },
  });
}

export function useWorkflows() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["workflows", activeTenant?.id],
    queryFn: () => apiClient.workflows.list(session?.token, activeTenant?.id),
  });
}

export function useSaveWorkflow() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (workflow: WorkflowDefinition) =>
      apiClient.workflows.save(workflow, session?.token, activeTenant?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["workflows"] });
    },
  });
}

export function useKnowledgeDocuments() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["knowledge", activeTenant?.id],
    queryFn: () => apiClient.knowledge.list(session?.token, activeTenant?.id),
  });
}

export function useUploadKnowledge() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) =>
      apiClient.knowledge.upload(file, session?.token, activeTenant?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["knowledge"] });
    },
  });
}

export function useReindexKnowledge() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (docId: string) =>
      apiClient.knowledge.reindex(docId, session?.token, activeTenant?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["knowledge"] });
    },
  });
}

export function useTools() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["tools", activeTenant?.id],
    queryFn: () => apiClient.tools.list(session?.token, activeTenant?.id),
  });
}

export function useToggleTool() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ toolId, enabled }: { toolId: string; enabled: boolean }) =>
      apiClient.tools.toggleTenant(
        toolId,
        enabled,
        session?.token,
        activeTenant?.id
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tools"] });
    },
  });
}

export function useUpdateToolSecret() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      toolId,
      secretValue,
    }: {
      toolId: string;
      secretValue: string;
    }) =>
      apiClient.tools.updateSecret(
        toolId,
        secretValue,
        session?.token,
        activeTenant?.id
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tools"] });
    },
  });
}

export function useExecutions() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["executions", activeTenant?.id],
    queryFn: () => apiClient.executions.list(session?.token, activeTenant?.id),
  });
}

export function useCancelExecution() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (executionId: string) =>
      apiClient.executions.cancel(executionId, session?.token, activeTenant?.id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["executions"] });
    },
  });
}

export function useApprovals() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["approvals", activeTenant?.id],
    queryFn: () => apiClient.approvals.list(session?.token, activeTenant?.id),
  });
}

export function useDecideApproval() {
  const { session, activeTenant } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      approvalId,
      decision,
      reason,
    }: {
      approvalId: string;
      decision: "approved" | "rejected";
      reason?: string;
    }) =>
      apiClient.approvals.decide(
        approvalId,
        decision,
        reason,
        session?.token,
        activeTenant?.id
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["approvals"] });
      void queryClient.invalidateQueries({ queryKey: ["executions"] });
    },
  });
}

export function useUsageSummary() {
  const { session, activeTenant } = useAuth();
  return useQuery({
    queryKey: ["usage", "summary", activeTenant?.id],
    queryFn: () => apiClient.usage.getSummary(session?.token, activeTenant?.id),
  });
}
