"use client";

import React, { useState } from "react";
import { ArrowDown, ArrowUp, GitBranch, Plus, Save, Trash2 } from "lucide-react";
import {
  WORKFLOW_STEP_TYPES,
  type WorkflowStep,
  type WorkflowStepType,
} from "@agentsphere/shared";
import { useSaveWorkflow, useWorkflows } from "@/hooks/use-api";
import { ErrorState, LoadingSkeleton, StatusBadge } from "@/components/ui/states";

export default function WorkflowsPage() {
  const workflowsQuery = useWorkflows();
  const saveWorkflow = useSaveWorkflow();

  const [workflowName, setWorkflowName] = useState("New Orchestration Pipeline");
  const [steps, setSteps] = useState<WorkflowStep[]>([
    {
      id: "step-1",
      order: 1,
      type: "Retrieval",
      name: "Fetch Policy Context",
      config: { index: "security_policy", topK: "5" },
    },
    {
      id: "step-2",
      order: 2,
      type: "LLM",
      name: "Draft Compliance Decision",
      config: { model: "gpt-4o", temperature: "0.2" },
    },
    {
      id: "step-3",
      order: 3,
      type: "Human Approval",
      name: "Operator Sign-off",
      config: { requiredRole: "workflow_operator" },
    },
  ]);
  const [selectedStepId, setSelectedStepId] = useState<string>("step-1");
  const [newStepType, setNewStepType] = useState<WorkflowStepType>("LLM");

  const selectedStep = steps.find((s) => s.id === selectedStepId) ?? steps[0];

  const addStep = () => {
    const id = `step-${Date.now()}`;
    const next: WorkflowStep = {
      id,
      order: steps.length + 1,
      type: newStepType,
      name: `${newStepType} Step ${steps.length + 1}`,
      config: {},
    };
    setSteps((prev) => [...prev, next]);
    setSelectedStepId(id);
  };

  const moveStep = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= steps.length) return;
    const copy = [...steps];
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    setSteps(copy.map((s, idx) => ({ ...s, order: idx + 1 })));
  };

  const removeStep = (id: string) => {
    setSteps((prev) =>
      prev.filter((s) => s.id !== id).map((s, idx) => ({ ...s, order: idx + 1 }))
    );
  };

  const updateSelectedConfig = (key: string, value: string) => {
    if (!selectedStep) return;
    setSteps((prev) =>
      prev.map((s) =>
        s.id === selectedStep.id
          ? { ...s, config: { ...s.config, [key]: value } }
          : s
      )
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Workflow Builder
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Compose ordered LLM, Tool, Retrieval, Condition, and Human Approval
            steps.
          </p>
        </div>

        <button
          type="button"
          disabled={saveWorkflow.isPending}
          onClick={() =>
            saveWorkflow.mutate({
              id: `wf-${Date.now()}`,
              name: workflowName,
              description: "Configured in Workflow Builder",
              steps,
              status: "draft",
              updatedAt: new Date().toISOString(),
            })
          }
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saveWorkflow.isPending ? "Saving..." : "Save Workflow"}
        </button>
      </div>

      {saveWorkflow.isError ? (
        <ErrorState message={saveWorkflow.error.message} />
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Step Sequence */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              aria-label="Workflow name"
              value={workflowName}
              onChange={(e) => setWorkflowName(e.target.value)}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-900"
            />
            <div className="flex items-center gap-2">
              <select
                aria-label="New step type"
                value={newStepType}
                onChange={(e) =>
                  setNewStepType(e.target.value as WorkflowStepType)
                }
                className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                {WORKFLOW_STEP_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={addStep}
                className="inline-flex items-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Step
              </button>
            </div>
          </div>

          <div className="mt-5 space-y-2.5">
            {steps.map((step, index) => (
              <div
                key={step.id}
                onClick={() => setSelectedStepId(step.id)}
                className={`flex cursor-pointer items-center justify-between rounded-xl border p-3.5 ${
                  selectedStep?.id === step.id
                    ? "border-indigo-500 bg-indigo-50/40"
                    : "border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center gap-3">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
                    {step.order}
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {step.name}
                    </p>
                    <p className="text-xs text-slate-500">{step.type}</p>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Move ${step.name} up`}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveStep(index, -1);
                    }}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${step.name} down`}
                    onClick={(e) => {
                      e.stopPropagation();
                      moveStep(index, 1);
                    }}
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${step.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      removeStep(step.id);
                    }}
                    className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Step Config Panel */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 lg:col-span-5">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <GitBranch className="h-4 w-4 text-indigo-600" />
            Step Configuration
          </h2>

          {selectedStep ? (
            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Step Name
                </label>
                <input
                  type="text"
                  value={selectedStep.name}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s) =>
                        s.id === selectedStep.id
                          ? { ...s, name: e.target.value }
                          : s
                      )
                    )
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Step Type
                </label>
                <select
                  value={selectedStep.type}
                  onChange={(e) =>
                    setSteps((prev) =>
                      prev.map((s) =>
                        s.id === selectedStep.id
                          ? { ...s, type: e.target.value as WorkflowStepType }
                          : s
                      )
                    )
                  }
                  className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  {WORKFLOW_STEP_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Target / Parameter
                </label>
                <input
                  type="text"
                  value={selectedStep.config.target ?? ""}
                  onChange={(e) =>
                    updateSelectedConfig("target", e.target.value)
                  }
                  placeholder="e.g. model=gpt-4o or condition=risk>0.7"
                  className="mt-1 block w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
            </div>
          ) : (
            <p className="mt-4 text-sm text-slate-500">
              Select a step to edit its configuration.
            </p>
          )}

          <div className="mt-6 border-t border-slate-200 pt-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Saved Workflows
            </h3>
            <div className="mt-2">
              {workflowsQuery.isLoading ? (
                <LoadingSkeleton rows={2} />
              ) : workflowsQuery.isError ? (
                <ErrorState message={workflowsQuery.error.message} />
              ) : !workflowsQuery.data || workflowsQuery.data.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No saved workflows returned from API yet.
                </p>
              ) : (
                <ul className="space-y-2">
                  {workflowsQuery.data.map((wf) => (
                    <li
                      key={wf.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                    >
                      <span className="font-medium text-slate-800">
                        {wf.name}
                      </span>
                      <StatusBadge status={wf.status} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
