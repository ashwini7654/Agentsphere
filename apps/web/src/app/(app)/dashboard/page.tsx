"use client";

import React, { useState } from "react";
import { Activity, Bot, CheckSquare, Coins } from "lucide-react";
import {
  useDashboardKpis,
  useDashboardUsage,
  useExecutions,
} from "@/hooks/use-api";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/states";

export default function DashboardPage() {
  const kpisQuery = useDashboardKpis();
  const usageQuery = useDashboardUsage();
  const executionsQuery = useExecutions();
  const [metric, setMetric] = useState<"executions" | "tokens">("executions");

  const usagePoints = usageQuery.data ?? [];
  const maxVal = Math.max(
    1,
    ...usagePoints.map((p) => (metric === "executions" ? p.executions : p.tokens))
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Real-time overview of active agents, executions, token spend, and
          approvals.
        </p>
      </div>

      {/* KPI Cards */}
      {kpisQuery.isLoading ? (
        <LoadingSkeleton rows={1} />
      ) : kpisQuery.isError ? (
        <ErrorState
          message={kpisQuery.error.message}
          onRetry={() => void kpisQuery.refetch()}
        />
      ) : kpisQuery.data ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Active Agents
              </span>
              <Bot className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {kpisQuery.data.activeAgents}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Executions Today
              </span>
              <Activity
                className="h-4 w-4 text-emerald-600"
                aria-hidden="true"
              />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {kpisQuery.data.executionsToday.toLocaleString()}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Token Cost
              </span>
              <Coins className="h-4 w-4 text-amber-600" aria-hidden="true" />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              ${kpisQuery.data.tokenCostUsd.toFixed(2)}
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Pending Approvals
              </span>
              <CheckSquare
                className="h-4 w-4 text-rose-600"
                aria-hidden="true"
              />
            </div>
            <p className="mt-3 text-3xl font-bold text-slate-900">
              {kpisQuery.data.pendingApprovals}
            </p>
          </div>
        </div>
      ) : null}

      {/* Interactive Usage Chart */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Usage Trend
            </h2>
            <p className="text-xs text-slate-500">
              Switch between daily execution volume and token consumption.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            <button
              type="button"
              onClick={() => setMetric("executions")}
              className={`rounded-lg px-3 py-1 text-xs font-medium ${
                metric === "executions"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Executions
            </button>
            <button
              type="button"
              onClick={() => setMetric("tokens")}
              className={`rounded-lg px-3 py-1 text-xs font-medium ${
                metric === "tokens"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600"
              }`}
            >
              Tokens
            </button>
          </div>
        </div>

        <div className="mt-6">
          {usageQuery.isLoading ? (
            <LoadingSkeleton rows={2} />
          ) : usageQuery.isError ? (
            <ErrorState
              message={usageQuery.error.message}
              onRetry={() => void usageQuery.refetch()}
            />
          ) : usagePoints.length === 0 ? (
            <EmptyState
              title="No usage metrics yet"
              description="Usage telemetry will appear here once agents begin executing workflows."
            />
          ) : (
            <div className="flex h-48 items-end gap-3 pt-4">
              {usagePoints.map((point) => {
                const value =
                  metric === "executions" ? point.executions : point.tokens;
                const heightPct = Math.max(8, Math.round((value / maxVal) * 100));
                return (
                  <div
                    key={point.date}
                    className="flex flex-1 flex-col items-center gap-2"
                  >
                    <span className="text-[11px] font-medium text-slate-600">
                      {value.toLocaleString()}
                    </span>
                    <div className="flex h-32 w-full items-end">
                      <div
                        className="w-full rounded-t-lg bg-indigo-600 transition-all"
                        style={{ height: `${heightPct}%` }}
                        title={`${point.date}: ${value.toLocaleString()}`}
                      />
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {point.date}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Recent Execution Traces */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-base font-semibold text-slate-900">
          Recent Execution Traces
        </h2>
        <div className="mt-4">
          {executionsQuery.isLoading ? (
            <LoadingSkeleton rows={3} />
          ) : executionsQuery.isError ? (
            <ErrorState
              message={executionsQuery.error.message}
              onRetry={() => void executionsQuery.refetch()}
            />
          ) : !executionsQuery.data || executionsQuery.data.length === 0 ? (
            <EmptyState
              title="No execution traces recorded"
              description="Run an agent or workflow to inspect latency, token usage, and step outputs."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                    <th className="py-2.5 pr-4 font-medium">Agent</th>
                    <th className="py-2.5 pr-4 font-medium">Status</th>
                    <th className="py-2.5 pr-4 font-medium">Latency</th>
                    <th className="py-2.5 pr-4 font-medium">Tokens</th>
                    <th className="py-2.5 font-medium">Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {executionsQuery.data.slice(0, 5).map((trace) => (
                    <tr key={trace.id}>
                      <td className="py-3 pr-4 font-medium text-slate-900">
                        {trace.agentName}
                      </td>
                      <td className="py-3 pr-4">
                        <StatusBadge status={trace.status} />
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {trace.totalLatencyMs} ms
                      </td>
                      <td className="py-3 pr-4 text-slate-600">
                        {trace.totalTokens.toLocaleString()}
                      </td>
                      <td className="py-3 text-slate-600">
                        ${trace.totalCostUsd.toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
