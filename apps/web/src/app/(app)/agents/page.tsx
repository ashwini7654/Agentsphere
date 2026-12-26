"use client";

import React, { useState } from "react";
import { Bot, Plus } from "lucide-react";
import { useAgents, useCreateAgent } from "@/hooks/use-api";
import { agentBuilderSchema, type AgentBuilderValues } from "@/lib/schemas";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/states";

const MODELS = ["gpt-4o", "gpt-4o-mini", "claude-3.5-sonnet", "gemini-2.0-flash"];
const AVAILABLE_TOOLS = ["web_search", "sql_query", "slack_notify", "jira_ticket"];
const AVAILABLE_KNOWLEDGE = ["product_docs", "security_policy", "runbooks"];

export default function AgentsPage() {
  const agentsQuery = useAgents();
  const createAgent = useCreateAgent();

  const [form, setForm] = useState<AgentBuilderValues>({
    name: "",
    description: "",
    systemPrompt: "",
    model: MODELS[0],
    temperature: 0.3,
    maxSteps: 10,
    tools: [],
    knowledgeSources: [],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const toggleItem = (
    field: "tools" | "knowledgeSources",
    item: string
  ) => {
    setForm((prev) => {
      const exists = prev[field].includes(item);
      return {
        ...prev,
        [field]: exists
          ? prev[field].filter((v) => v !== item)
          : [...prev[field], item],
      };
    });
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    const parsed = agentBuilderSchema.safeParse(form);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!nextErrors[key]) nextErrors[key] = issue.message;
      }
      setErrors(nextErrors);
      return;
    }

    try {
      await createAgent.mutateAsync(parsed.data);
      setForm({
        name: "",
        description: "",
        systemPrompt: "",
        model: MODELS[0],
        temperature: 0.3,
        maxSteps: 10,
        tools: [],
        knowledgeSources: [],
      });
    } catch {
      // Handled via createAgent.error
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Agents
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your agent directory and configure new autonomous agents.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Agent Builder Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <Plus className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            Agent Builder
          </h2>

          {createAgent.isError ? (
            <div className="mt-4">
              <ErrorState message={createAgent.error.message} />
            </div>
          ) : null}

          <form onSubmit={handleCreate} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="agent-name"
                className="block text-xs font-medium text-slate-700"
              >
                Agent Name
              </label>
              <input
                id="agent-name"
                type="text"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="Customer Triage Agent"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
              {errors.name ? (
                <p className="mt-1 text-xs text-rose-600">{errors.name}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="agent-desc"
                className="block text-xs font-medium text-slate-700"
              >
                Description
              </label>
              <input
                id="agent-desc"
                type="text"
                value={form.description}
                onChange={(e) =>
                  setForm({ ...form, description: e.target.value })
                }
                placeholder="Routes incoming support tickets with SLA checks"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
              {errors.description ? (
                <p className="mt-1 text-xs text-rose-600">
                  {errors.description}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="agent-prompt"
                className="block text-xs font-medium text-slate-700"
              >
                System Prompt
              </label>
              <textarea
                id="agent-prompt"
                rows={4}
                value={form.systemPrompt}
                onChange={(e) =>
                  setForm({ ...form, systemPrompt: e.target.value })
                }
                placeholder="You are an enterprise support triage assistant..."
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
              {errors.systemPrompt ? (
                <p className="mt-1 text-xs text-rose-600">
                  {errors.systemPrompt}
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-3 sm:col-span-1">
                <label
                  htmlFor="agent-model"
                  className="block text-xs font-medium text-slate-700"
                >
                  Model
                </label>
                <select
                  id="agent-model"
                  value={form.model}
                  onChange={(e) => setForm({ ...form, model: e.target.value })}
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-sm"
                >
                  {MODELS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="agent-temp"
                  className="block text-xs font-medium text-slate-700"
                >
                  Temperature
                </label>
                <input
                  id="agent-temp"
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={form.temperature}
                  onChange={(e) =>
                    setForm({ ...form, temperature: Number(e.target.value) })
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="agent-steps"
                  className="block text-xs font-medium text-slate-700"
                >
                  Max Steps
                </label>
                <input
                  id="agent-steps"
                  type="number"
                  min="1"
                  max="50"
                  value={form.maxSteps}
                  onChange={(e) =>
                    setForm({ ...form, maxSteps: Number(e.target.value) })
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700">
                Attached Tools
              </span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {AVAILABLE_TOOLS.map((tool) => {
                  const selected = form.tools.includes(tool);
                  return (
                    <button
                      key={tool}
                      type="button"
                      onClick={() => toggleItem("tools", tool)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        selected
                          ? "border-indigo-600 bg-indigo-50 text-indigo-700"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      {tool}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700">
                Knowledge Sources
              </span>
              <div className="mt-1.5 flex flex-wrap gap-2">
                {AVAILABLE_KNOWLEDGE.map((source) => {
                  const selected = form.knowledgeSources.includes(source);
                  return (
                    <button
                      key={source}
                      type="button"
                      onClick={() => toggleItem("knowledgeSources", source)}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        selected
                          ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                          : "border-slate-200 bg-slate-50 text-slate-600"
                      }`}
                    >
                      {source}
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="submit"
              disabled={createAgent.isPending}
              className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
            >
              {createAgent.isPending ? "Saving agent..." : "Create Agent"}
            </button>
          </form>
        </section>

        {/* Agent Directory */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <h2 className="text-base font-semibold text-slate-900">
            Agent Directory
          </h2>
          <div className="mt-4">
            {agentsQuery.isLoading ? (
              <LoadingSkeleton rows={3} />
            ) : agentsQuery.isError ? (
              <ErrorState
                message={agentsQuery.error.message}
                onRetry={() => void agentsQuery.refetch()}
              />
            ) : !agentsQuery.data || agentsQuery.data.length === 0 ? (
              <EmptyState
                title="No agents configured"
                description="Use the Agent Builder form to register your first tenant agent."
              />
            ) : (
              <div className="space-y-3">
                {agentsQuery.data.map((agent) => (
                  <div
                    key={agent.id}
                    className="rounded-xl border border-slate-200 p-4 hover:border-slate-300"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Bot className="h-5 w-5 text-indigo-600" />
                        <div>
                          <h3 className="text-sm font-semibold text-slate-900">
                            {agent.name}
                          </h3>
                          <p className="text-xs text-slate-500">
                            {agent.description}
                          </p>
                        </div>
                      </div>
                      <StatusBadge status={agent.status} />
                    </div>
                    <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-600">
                      <span>Model: {agent.model}</span>
                      <span>Temp: {agent.temperature}</span>
                      <span>Max Steps: {agent.maxSteps}</span>
                      <span>Tools: {agent.tools.length}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
