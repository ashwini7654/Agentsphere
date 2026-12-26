"use client";

import React, { useState } from "react";
import { Check, ShieldAlert, X } from "lucide-react";
import type { ApprovalRequest } from "@agentsphere/shared";
import { useApprovals, useDecideApproval } from "@/hooks/use-api";
import { approvalRejectSchema } from "@/lib/schemas";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/states";

export default function ApprovalsPage() {
  const approvalsQuery = useApprovals();
  const decideMutation = useDecideApproval();

  const [rejectTarget, setRejectTarget] = useState<ApprovalRequest | null>(
    null
  );
  const [rejectReason, setRejectReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);

  const handleRejectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReasonError(null);

    const parsed = approvalRejectSchema.safeParse({ reason: rejectReason });
    if (!parsed.success) {
      setReasonError(parsed.error.issues[0]?.message ?? "Invalid reason.");
      return;
    }

    if (!rejectTarget) return;
    await decideMutation.mutateAsync({
      approvalId: rejectTarget.id,
      decision: "rejected",
      reason: parsed.data.reason,
    });
    setRejectTarget(null);
    setRejectReason("");
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Human-in-the-Loop Approvals
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Review paused high-risk agent actions and approve or reject with an
          audit reason.
        </p>
      </div>

      {approvalsQuery.isLoading ? (
        <LoadingSkeleton rows={3} />
      ) : approvalsQuery.isError ? (
        <ErrorState
          message={approvalsQuery.error.message}
          onRetry={() => void approvalsQuery.refetch()}
        />
      ) : !approvalsQuery.data || approvalsQuery.data.length === 0 ? (
        <EmptyState
          title="Approval queue is clear"
          description="No agent actions are currently awaiting human review."
        />
      ) : (
        <div className="space-y-3">
          {approvalsQuery.data.map((req) => (
            <div
              key={req.id}
              className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2.5">
                  <ShieldAlert className="h-4 w-4 text-amber-600" />
                  <span className="text-sm font-semibold text-slate-900">
                    {req.agentName}
                  </span>
                  <StatusBadge status={req.riskLevel} />
                  <StatusBadge status={req.status} />
                </div>
                <p className="text-sm text-slate-700">{req.actionSummary}</p>
                <p className="text-xs text-slate-500">
                  Requested by {req.requestedBy} • {req.createdAt}
                </p>
              </div>

              {req.status === "pending" ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={decideMutation.isPending}
                    onClick={() =>
                      decideMutation.mutate({
                        approvalId: req.id,
                        decision: "approved",
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={decideMutation.isPending}
                    onClick={() => setRejectTarget(req)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {/* Reject Reason Modal */}
      {rejectTarget ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reject Approval Request"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-base font-semibold text-slate-900">
              Reject Action &mdash; {rejectTarget.agentName}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Provide a clear reason for rejecting this execution step.
            </p>

            <form onSubmit={handleRejectSubmit} className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="reject-reason"
                  className="block text-xs font-medium text-slate-700"
                >
                  Rejection Reason
                </label>
                <textarea
                  id="reject-reason"
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Missing compliance sign-off for production write..."
                  className="mt-1 w-full rounded-xl border border-slate-300 p-3 text-sm"
                />
                {reasonError ? (
                  <p className="mt-1 text-xs text-rose-600">{reasonError}</p>
                ) : null}
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRejectTarget(null);
                    setRejectReason("");
                    setReasonError(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={decideMutation.isPending}
                  className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Confirm Reject
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
