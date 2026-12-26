import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { USER_ROLES } from "@agentsphere/shared";
import { Providers } from "@/components/providers";
import LoginPage from "@/app/login/page";
import SignupPage from "@/app/signup/page";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock }),
  usePathname: () => "/login",
}));

describe("Auth forms validation and role rendering", () => {
  beforeEach(() => {
    pushMock.mockReset();
    vi.restoreAllMocks();
  });

  it("validates login email and password before calling API", async () => {
    const user = userEvent.setup();
    render(
      <Providers>
        <LoginPage />
      </Providers>
    );

    await user.click(screen.getByRole("button", { name: /sign in/i }));

    expect(
      await screen.findByText(/please enter a valid work email address/i)
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/password must be at least 8 characters/i)
    ).toBeInTheDocument();
  });

  it("displays clean API error message when login request fails", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(
      new Error("ECONNREFUSED")
    );

    render(
      <Providers>
        <LoginPage />
      </Providers>
    );

    await user.type(screen.getByLabelText(/work email/i), "dev@acme.ai");
    await user.type(screen.getByLabelText(/password/i), "SecurePass1");
    await user.click(screen.getByRole("button", { name: /sign in/i }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/unable to reach the agentsphere api/i);
    expect(alert).not.toHaveTextContent(/ECONNREFUSED/i);
  });

  it("renders all five RBAC roles on signup and validates fields", async () => {
    const user = userEvent.setup();
    render(
      <Providers>
        <SignupPage />
      </Providers>
    );

    const roleSelect = screen.getByLabelText(/role/i);
    for (const role of USER_ROLES) {
      expect(
        screen.getByRole("option", { name: new RegExp(role, "i") })
      ).toBeInTheDocument();
    }
    expect(roleSelect).toHaveValue("ai_builder");

    await user.click(screen.getByRole("button", { name: /create account/i }));

    expect(
      await screen.findByText(/full name must be at least 2 characters/i)
    ).toBeInTheDocument();
    expect(
      await screen.findByText(/organization name must be at least 2 characters/i)
    ).toBeInTheDocument();
  });
});
