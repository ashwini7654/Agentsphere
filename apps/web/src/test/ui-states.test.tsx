import React from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  StatusBadge,
} from "@/components/ui/states";
import { agentBuilderSchema } from "@/lib/schemas";

describe("UI states and schema validation", () => {
  it("renders EmptyState with title, description, and optional action", () => {
    render(
      <EmptyState
        title="No agents configured"
        description="Create your first agent to get started."
        action={<button type="button">New Agent</button>}
      />
    );

    expect(screen.getByText("No agents configured")).toBeInTheDocument();
    expect(
      screen.getByText("Create your first agent to get started.")
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "New Agent" })
    ).toBeInTheDocument();
  });

  it("renders ErrorState with retry callback", async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();

    render(
      <ErrorState
        message="Service temporarily unavailable."
        onRetry={onRetry}
      />
    );

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Service temporarily unavailable."
    );
    await user.click(screen.getByRole("button", { name: /retry/i }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("renders LoadingSkeleton and StatusBadge", () => {
    render(
      <>
        <LoadingSkeleton rows={2} />
        <StatusBadge status="waiting_approval" />
      </>
    );

    expect(
      screen.getByRole("status", { name: /loading content/i })
    ).toBeInTheDocument();
    expect(screen.getByText("waiting approval")).toBeInTheDocument();
  });

  it("validates agent builder schema bounds", () => {
    const invalid = agentBuilderSchema.safeParse({
      name: "A",
      description: "short",
      systemPrompt: "too short",
      model: "",
      temperature: 3,
      maxSteps: 0,
      tools: [],
      knowledgeSources: [],
    });

    expect(invalid.success).toBe(false);
  });
});
