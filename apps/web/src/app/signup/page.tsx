"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, Bot, Loader2 } from "lucide-react";
import { ROLE_LABELS, USER_ROLES, type UserRole } from "@agentsphere/shared";
import { signupSchema, type SignupFormValues } from "@/lib/schemas";
import { useSignupMutation } from "@/hooks/use-api";
import { ApiClientError } from "@/lib/api-client";

export default function SignupPage() {
  const router = useRouter();
  const signupMutation = useSignupMutation();

  const [values, setValues] = useState<SignupFormValues>({
    name: "",
    organizationName: "",
    email: "",
    password: "",
    role: "ai_builder",
  });
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<keyof SignupFormValues, string>>
  >({});

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});

    const parsed = signupSchema.safeParse(values);
    if (!parsed.success) {
      const errors: Partial<Record<keyof SignupFormValues, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof SignupFormValues | undefined;
        if (key && !errors[key]) {
          errors[key] = issue.message;
        }
      }
      setFieldErrors(errors);
      return;
    }

    try {
      await signupMutation.mutateAsync(parsed.data);
      router.push("/dashboard");
    } catch {
      // Error surfaced cleanly via signupMutation.error
    }
  };

  const apiErrorMessage =
    signupMutation.error instanceof ApiClientError
      ? signupMutation.error.message
      : signupMutation.error
        ? "Unable to create account right now. Please try again."
        : null;

  return (
    <div className="flex min-h-screen flex-col justify-center bg-slate-50 px-4 py-12 sm:px-6 lg:px-8">
      <div className="mx-auto w-full max-w-md">
        <Link
          href="/"
          className="mx-auto flex w-fit items-center gap-2.5 font-semibold text-slate-900"
        >
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Bot className="h-5 w-5" aria-hidden="true" />
          </div>
          <span className="text-lg tracking-tight">AgentSphere</span>
        </Link>

        <div className="mt-8 rounded-2xl border border-slate-200 bg-white p-8 shadow-xs">
          <h1 className="text-xl font-bold text-slate-900">
            Create your AgentSphere account
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Provision a multi-tenant workspace and select your primary role.
          </p>

          {apiErrorMessage ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
                aria-hidden="true"
              />
              <span>{apiErrorMessage}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="signup-name"
                className="block text-sm font-medium text-slate-700"
              >
                Full name
              </label>
              <input
                id="signup-name"
                name="name"
                type="text"
                value={values.name}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, name: e.target.value }))
                }
                placeholder="Alex Morgan"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.name ? (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.name}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="signup-org"
                className="block text-sm font-medium text-slate-700"
              >
                Organization name
              </label>
              <input
                id="signup-org"
                name="organizationName"
                type="text"
                value={values.organizationName}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    organizationName: e.target.value,
                  }))
                }
                placeholder="Acme AI Labs"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.organizationName ? (
                <p className="mt-1 text-xs text-rose-600">
                  {fieldErrors.organizationName}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="signup-email"
                className="block text-sm font-medium text-slate-700"
              >
                Work email
              </label>
              <input
                id="signup-email"
                name="email"
                type="email"
                value={values.email}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, email: e.target.value }))
                }
                placeholder="alex@acme.ai"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.email ? (
                <p className="mt-1 text-xs text-rose-600">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="signup-role"
                className="block text-sm font-medium text-slate-700"
              >
                Role
              </label>
              <select
                id="signup-role"
                name="role"
                value={values.role}
                onChange={(e) =>
                  setValues((prev) => ({
                    ...prev,
                    role: e.target.value as UserRole,
                  }))
                }
                className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              >
                {USER_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]} ({role})
                  </option>
                ))}
              </select>
              {fieldErrors.role ? (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.role}</p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="signup-password"
                className="block text-sm font-medium text-slate-700"
              >
                Password
              </label>
              <input
                id="signup-password"
                name="password"
                type="password"
                value={values.password}
                onChange={(e) =>
                  setValues((prev) => ({ ...prev, password: e.target.value }))
                }
                placeholder="Min 8 chars, 1 uppercase, 1 number"
                className="mt-1 block w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
              {fieldErrors.password ? (
                <p className="mt-1 text-xs text-rose-600">
                  {fieldErrors.password}
                </p>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={signupMutation.isPending}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {signupMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Creating workspace...
                </>
              ) : (
                "Create account"
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
