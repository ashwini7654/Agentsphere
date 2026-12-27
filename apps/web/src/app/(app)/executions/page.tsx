"use client";

import React, { useState } from "react";
import { Activity, Clock, Coins, Play, XCircle } from "lucide-react";
import type { ExecutionTrace } from "@agentsphere/shared";
import { useAuth } from "@/components/providers";
import { useAgents, useCancelExecution, useExecutions } from "@/hooks/use-api";
import { apiClient } from "@/lib/api-client";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/states";

export default function ExecutionsPage() {
  const { session, activeTenant } = useAuth();
  const agentsQuery = useAgents();
  const executionsQuery = useExecutions();
  const cancelMutation = useCancelExecution();
  const [selected, setSelected] = useState<ExecutionTrace | null>(null);
  const [streamAgentId, setStreamAgentId] = useState("");
  const [streamInput, setStreamInput] = useState("");
  const [streamOutput, setStreamOutput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);

  const agents = agentsQuery.data ?? [];
  const effectiveAgentId = streamAgentId || agents[0]?.id || "";
  const traces = executionsQuery.data ?? [];
  const activeTrace = selected ?? traces[0] ?? null;

  const handleStreamRun = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveAgentId || !streamInput.trim()) return;
    setStreamError(null);
    setStreamOutput("");
    setIsStreaming(true);
    try {
      await apiClient.executions.stream(
        { agentId: effectiveAgentId, input: streamInput.trim() },
        (delta) => setStreamOutput((prev) => prev + delta),
        session?.token,
        activeTenant?.id
      );
    } catch (err) {
      setStreamError(
        err instanceof Error ? err.message : "Failed to stream execution."
      );
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Executions &amp; Traces
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Inspect step-by-step execution timelines, tool calls, latency, tokens,
          and cost.
        </p>
      </div>

      {/* Live SSE Stream Runner */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">
          Live Agent Stream
        </h2>
        <form
          onSubmit={(e) => void handleStreamRun(e)}
          className="mt-3 flex flex-col gap-3 sm:flex-row"
        >
          <select
            aria-label="Select agent for streaming"
            value={effectiveAgentId}
            onChange={(e) => setStreamAgentId(e.target.value)}
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 sm:w-56"
          >
            {agents.length === 0 ? (
              <option value="">No agents available</option>
            ) : (
              agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))
            )}
          </select>
          <input
            type="text"
            value={streamInput}
            onChange={(e) => setStreamInput(e.target.value)}
            placeholder="Enter a prompt to stream live..."
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900"
          />
          <button
            type="submit"
            disabled={isStreaming || !effectiveAgentId || !streamInput.trim()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Play className="h-4 w-4" />
            {isStreaming ? "Streaming..." : "Stream Run"}
          </button>
        </form>
        {streamError ? (
          <p role="alert" className="mt-2 text-xs text-rose-600">
            {streamError}
          </p>
        ) : null}
        {streamOutput ? (
          <pre className="mt-3 whitespace-pre-wrap rounded-xl bg-slate-950 p-3 text-xs text-emerald-300">
            {streamOutput}
          </pre>
        ) : null}
      </section>

      {executionsQuery.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : executionsQuery.isError ? (
        <ErrorState
          message={executionsQuery.error.message}
          onRetry={() => void executionsQuery.refetch()}
        />
      ) : traces.length === 0 ? (
        <EmptyState
          title="No execution traces yet"
          description="Executed agent runs and workflow traces will appear here."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Trace List */}
          <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Execution History
            </h2>
            {traces.map((trace) => (
              <button
                key={trace.id}
                type="button"
                onClick={() => setSelected(trace)}
                className={`w-full rounded-xl border p-3.5 text-left ${
                  activeTrace?.id === trace.id
                    ? "border-indigo-500 bg-indigo-50/40"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Activity className="h-4 w-4 text-indigo-600" />
                    {trace.agentName}
                  </span>
                  <StatusBadge status={trace.status} />
                </div>
                <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {trace.totalLatencyMs} ms
                  </span>
                  <span>{trace.totalTokens.toLocaleString()} tokens</span>
                  <span className="inline-flex items-center gap-1">
                    <Coins className="h-3 w-3" /> ${trace.totalCostUsd.toFixed(4)}
                  </span>
                </div>
              </button>
            ))}
          </section>

          {/* Step-by-step Trace Timeline */}
          <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
            {activeTrace ? (
              <>
                <div className="flex items-center justify-between border-b border-slate-200 pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      Trace Timeline &mdash; {activeTrace.agentName}
                    </h2>
                    <p className="text-xs text-slate-500">
                      Started {activeTrace.startedAt} •{" "}
                      {activeTrace.steps.length} steps
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={activeTrace.status} />
                    {["running", "waiting_approval", "awaiting_approval"].includes(
                      activeTrace.status
                    ) ? (
                      <button
                        type="button"
                        disabled={cancelMutation.isPending}
                        onClick={() => cancelMutation.mutate(activeTrace.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    ) : null}
                  </div>
                </div>

                <ol className="mt-5 space-y-4">
                  {activeTrace.steps.map((step, idx) => (
                    <li
                      key={step.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-4"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {idx + 1}. {step.stepName} ({step.type})
                        </span>
                        <StatusBadge status={step.status} />
                      </div>
                      {step.toolCall ? (
                        <p className="mt-1.5 text-xs font-medium text-indigo-700">
                          Tool call: {step.toolCall}
                        </p>
                      ) : null}
                      <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                          <span className="font-semibold text-slate-500">
                            Input:
                          </span>
                          <p className="mt-1 text-slate-800">{step.input}</p>
                        </div>
                        <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                          <span className="font-semibold text-slate-500">
                            Output:
                          </span>
                          <p className="mt-1 text-slate-800">{step.output}</p>
                        </div>
                      </div>
                      <div className="mt-2 flex gap-4 text-[11px] text-slate-500">
                        <span>Latency: {step.latencyMs} ms</span>
                        <span>Tokens: {step.tokens}</span>
                        <span>Cost: ${step.costUsd.toFixed(4)}</span>
                      </div>
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
