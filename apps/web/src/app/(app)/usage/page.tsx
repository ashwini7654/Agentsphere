"use client";

import React, { useState } from "react";
import { BarChart3, Check } from "lucide-react";
import { useAuth } from "@/components/providers";
import { useUsageSummary } from "@/hooks/use-api";
import { apiClient } from "@/lib/api-client";
import { EmptyState, ErrorState, LoadingSkeleton } from "@/components/ui/states";

const PLANS = [
  {
    name: "Starter" as const,
    price: "$49/mo",
    tokens: "5M tokens",
    executions: "25,000 runs",
  },
  {
    name: "Growth" as const,
    price: "$249/mo",
    tokens: "50M tokens",
    executions: "250,000 runs",
  },
  {
    name: "Enterprise" as const,
    price: "$999/mo",
    tokens: "500M tokens",
    executions: "2,500,000 runs",
  },
];

export default function UsagePage() {
  const { session, activeTenant } = useAuth();
  const usageQuery = useUsageSummary();
  const [selectedPlan, setSelectedPlan] = useState<
    "Starter" | "Growth" | "Enterprise" | null
  >(null);
  const [planFeedback, setPlanFeedback] = useState<string | null>(null);
  const [planLoading, setPlanLoading] = useState(false);

  const summary = usageQuery.data;
  const activePlan = selectedPlan ?? summary?.planName ?? "Starter";
  const tokenPct = summary
    ? Math.min(
        100,
        Math.round((summary.tokensUsed / Math.max(1, summary.monthlyTokenQuota)) * 100)
      )
    : 0;
  const execPct = summary
    ? Math.min(
        100,
        Math.round(
          (summary.executionsUsed / Math.max(1, summary.monthlyExecutionQuota)) *
            100
        )
      )
    : 0;

  const handleSelectPlan = async (planName: "Starter" | "Growth" | "Enterprise") => {
    setSelectedPlan(planName);
    setPlanLoading(true);
    setPlanFeedback(null);
    try {
      const res = await apiClient.usage.selectPlan(
        planName,
        session?.token,
        activeTenant?.id
      );
      if (res.planDetails) {
        setPlanFeedback(
          `${res.planDetails.name} tier includes ${Number(res.planDetails.monthly_token_quota).toLocaleString()} monthly tokens and ${Number(res.planDetails.monthly_execution_quota).toLocaleString()} executions.`
        );
      } else {
        setPlanFeedback(`${planName} plan preview selected.`);
      }
    } catch (err) {
      setPlanFeedback(
        err instanceof Error ? err.message : "Unable to load plan details."
      );
    } finally {
      setPlanLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Usage &amp; Billing
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Monitor monthly token consumption, execution quotas, and subscription
          tiers.
        </p>
      </div>

      {usageQuery.isLoading ? (
        <LoadingSkeleton rows={2} />
      ) : usageQuery.isError ? (
        <ErrorState
          message={usageQuery.error.message}
          onRetry={() => void usageQuery.refetch()}
        />
      ) : !summary ? (
        <EmptyState
          title="No usage summary available"
          description="Quota metrics will populate once your organization runs agents."
        />
      ) : (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-indigo-600" />
              <h2 className="text-base font-semibold text-slate-900">
                Current Plan: {summary.planName}
              </h2>
            </div>
            <span className="text-sm font-semibold text-slate-900">
              Current Spend: ${summary.estimatedSpendUsd.toFixed(2)}
            </span>
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-slate-700">
              <span>Token Quota</span>
              <span>
                {summary.tokensUsed.toLocaleString()} /{" "}
                {summary.monthlyTokenQuota.toLocaleString()} ({tokenPct}%)
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-600"
                style={{ width: `${tokenPct}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-medium text-slate-700">
              <span>Execution Quota</span>
              <span>
                {summary.executionsUsed.toLocaleString()} /{" "}
                {summary.monthlyExecutionQuota.toLocaleString()} ({execPct}%)
              </span>
            </div>
            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-emerald-600"
                style={{ width: `${execPct}%` }}
              />
            </div>
          </div>
        </section>
      )}

      {/* Subscription Plan Cards */}
      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Subscription Plans
          </h2>
          {planFeedback ? (
            <span className="text-xs font-medium text-indigo-700">
              {planFeedback}
            </span>
          ) : null}
        </div>
        <div className="mt-3 grid gap-4 md:grid-cols-3">
          {PLANS.map((plan) => {
            const active = activePlan === plan.name;
            return (
              <div
                key={plan.name}
                className={`rounded-2xl border p-5 ${
                  active
                    ? "border-indigo-600 bg-indigo-50/30"
                    : "border-slate-200 bg-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold text-slate-900">
                    {plan.name}
                  </h3>
                  <span className="text-sm font-semibold text-indigo-700">
                    {plan.price}
                  </span>
                </div>
                <ul className="mt-3 space-y-1.5 text-xs text-slate-600">
                  <li className="flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    {plan.tokens}
                  </li>
                  <li className="flex items-center gap-1.5">
                    <Check className="h-3.5 w-3.5 text-emerald-600" />
                    {plan.executions}
                  </li>
                </ul>
                <button
                  type="button"
                  disabled={planLoading}
                  onClick={() => void handleSelectPlan(plan.name)}
                  className={`mt-4 w-full rounded-xl px-3 py-2 text-xs font-semibold ${
                    active
                      ? "bg-indigo-600 text-white"
                      : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {active ? "Active Tier" : "Select Plan"}
                </button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
