"use client";

import React, { useState } from "react";
import { CheckCircle2, FileText } from "lucide-react";
import { usePromotePrompt, usePrompts } from "@/hooks/use-api";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/states";

export default function PromptsPage() {
  const promptsQuery = usePrompts();
  const promoteMutation = usePromotePrompt();

  const [selectedId, setSelectedId] = useState<string>("");
  const [compareId, setCompareId] = useState<string>("");
  const [draftContent, setDraftContent] = useState<string>("");

  const versions = promptsQuery.data ?? [];
  const selected =
    versions.find((v) => v.id === selectedId) ?? versions[0] ?? null;
  const baseline =
    versions.find((v) => v.id === compareId) ??
    versions.find((v) => v.isProduction) ??
    versions[1] ??
    selected;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Prompts &amp; Versioning
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Edit system prompts, compare versions side-by-side, and promote
          releases to production.
        </p>
      </div>

      {promptsQuery.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : promptsQuery.isError ? (
        <ErrorState
          message={promptsQuery.error.message}
          onRetry={() => void promptsQuery.refetch()}
        />
      ) : versions.length === 0 ? (
        <EmptyState
          title="No prompt versions found"
          description="Create or sync prompt templates from the API to inspect version history and diffs."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Version History */}
          <aside className="rounded-2xl border border-slate-200 bg-white p-4 lg:col-span-4">
            <h2 className="text-sm font-semibold text-slate-900">
              Version History
            </h2>
            <div className="mt-3 space-y-2">
              {versions.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(v.id);
                    setDraftContent(v.content);
                  }}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    selected?.id === v.id
                      ? "border-indigo-500 bg-indigo-50/50"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                      <FileText className="h-4 w-4 text-indigo-600" />
                      {v.name} ({v.version})
                    </span>
                    {v.isProduction ? (
                      <StatusBadge status="active" />
                    ) : (
                      <StatusBadge status="draft" />
                    )}
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    By {v.author} • {v.createdAt}
                  </p>
                </button>
              ))}
            </div>
          </aside>

          {/* Editor & Side-by-Side Diff */}
          <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-8">
            {selected ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">
                      {selected.name} &mdash; {selected.version}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {selected.isProduction
                        ? "Currently serving production traffic"
                        : "Draft version"}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={selected.isProduction || promoteMutation.isPending}
                    onClick={() => promoteMutation.mutate(selected.id)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {selected.isProduction
                      ? "In Production"
                      : promoteMutation.isPending
                        ? "Promoting..."
                        : "Promote to Production"}
                  </button>
                </div>

                <div>
                  <label
                    htmlFor="prompt-editor"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Prompt Editor
                  </label>
                  <textarea
                    id="prompt-editor"
                    rows={6}
                    value={draftContent || selected.content}
                    onChange={(e) => setDraftContent(e.target.value)}
                    className="mt-1.5 w-full rounded-xl border border-slate-300 p-3 font-mono text-xs text-slate-800 focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Side-by-Side Diff View
                    </h3>
                    <select
                      aria-label="Compare against version"
                      value={baseline?.id ?? ""}
                      onChange={(e) => setCompareId(e.target.value)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>
                          Compare with {v.version}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mt-2 grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="mb-1.5 text-[11px] font-semibold text-slate-500">
                        Baseline ({baseline?.version})
                      </p>
                      <pre className="whitespace-pre-wrap font-mono text-xs text-slate-700">
                        {baseline?.content}
                      </pre>
                    </div>
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
                      <p className="mb-1.5 text-[11px] font-semibold text-indigo-700">
                        Selected ({selected.version})
                      </p>
                      <pre className="whitespace-pre-wrap font-mono text-xs text-slate-900">
                        {draftContent || selected.content}
                      </pre>
                    </div>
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
