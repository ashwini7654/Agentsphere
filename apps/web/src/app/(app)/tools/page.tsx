"use client";

import React, { useState } from "react";
import { KeyRound, Shield, Wrench } from "lucide-react";
import type { ToolDefinition } from "@agentsphere/shared";
import {
  useToggleTool,
  useTools,
  useUpdateToolSecret,
} from "@/hooks/use-api";
import { EmptyState, ErrorState, LoadingSkeleton } from "@/components/ui/states";

export default function ToolsPage() {
  const toolsQuery = useTools();
  const toggleTool = useToggleTool();
  const updateSecret = useUpdateToolSecret();

  const [selectedTool, setSelectedTool] = useState<ToolDefinition | null>(null);
  const [secretInput, setSecretInput] = useState("");

  const tools = toolsQuery.data ?? [];
  const activeTool = selectedTool ?? tools[0] ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Tools &amp; Secrets
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Inspect tool JSON schemas, manage tenant allowlists, and configure
          masked secrets.
        </p>
      </div>

      {toolsQuery.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : toolsQuery.isError ? (
        <ErrorState
          message={toolsQuery.error.message}
          onRetry={() => void toolsQuery.refetch()}
        />
      ) : tools.length === 0 ? (
        <EmptyState
          title="No tools registered"
          description="Register external APIs or internal functions in the tool registry."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Tool Registry List */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-5">
            <h2 className="text-sm font-semibold text-slate-900">
              Tool Registry
            </h2>
            {tools.map((tool) => (
              <div
                key={tool.id}
                onClick={() => setSelectedTool(tool)}
                className={`cursor-pointer rounded-xl border p-4 ${
                  activeTool?.id === tool.id
                    ? "border-indigo-500 bg-indigo-50/40"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Wrench className="h-4 w-4 text-indigo-600" />
                    {tool.name}
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={tool.enabledForTenant}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleTool.mutate({
                        toolId: tool.id,
                        enabled: !tool.enabledForTenant,
                      });
                    }}
                    className={`rounded-full px-3 py-1 text-xs font-medium ${
                      tool.enabledForTenant
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-slate-200 text-slate-600"
                    }`}
                  >
                    {tool.enabledForTenant ? "Allowed" : "Blocked"}
                  </button>
                </div>
                <p className="mt-1 text-xs text-slate-500">{tool.description}</p>
              </div>
            ))}
          </section>

          {/* Schema Viewer & Secret Config */}
          <section className="space-y-6 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
            {activeTool ? (
              <>
                <div>
                  <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                    <Shield className="h-4 w-4 text-indigo-600" />
                    JSON Schema &mdash; {activeTool.name}
                  </h2>
                  <pre className="mt-3 max-h-64 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-xs text-slate-100">
                    {JSON.stringify(activeTool.schema, null, 2)}
                  </pre>
                </div>

                <div className="border-t border-slate-200 pt-5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <KeyRound className="h-4 w-4 text-amber-600" />
                    Masked Secret Configuration
                  </h3>
                  <p className="mt-1 text-xs text-slate-500">
                    Current secret:{" "}
                    <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-800">
                      {activeTool.hasSecret
                        ? activeTool.maskedSecret
                        : "Not configured"}
                    </code>
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="password"
                      value={secretInput}
                      onChange={(e) => setSecretInput(e.target.value)}
                      placeholder="Enter new API key or token"
                      className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      disabled={!secretInput.trim() || updateSecret.isPending}
                      onClick={() => {
                        updateSecret.mutate({
                          toolId: activeTool.id,
                          secretValue: secretInput,
                        });
                        setSecretInput("");
                      }}
                      className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                    >
                      Save Secret
                    </button>
                  </div>
                </div>
              </>
            ) : null}
          </section>
        </div>
      )}
    </div>
  );
}
