import Link from "next/link";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Database,
  GitBranch,
  Layers,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

const FEATURES = [
  {
    title: "Multi-Tenant Agent Builder",
    description:
      "Configure foundation models, system prompts, temperature, step limits, and scoped tools per organization.",
    icon: Bot,
  },
  {
    title: "Versioned Prompt Registry",
    description:
      "Compare prompt revisions side-by-side and promote verified prompts to production with full auditability.",
    icon: Sparkles,
  },
  {
    title: "Deterministic Workflow Studio",
    description:
      "Compose LLM, Tool, Retrieval, Condition, and Human Approval steps into observable pipelines.",
    icon: GitBranch,
  },
  {
    title: "RAG Knowledge Pipelines",
    description:
      "Ingest documents, inspect semantic chunks, track indexing status, and trigger instant re-indexing.",
    icon: Database,
  },
  {
    title: "Human-in-the-Loop Governance",
    description:
      "Pause high-risk agent actions for operator review with structured approve/reject reason trails.",
    icon: ShieldCheck,
  },
  {
    title: "Scoped Tool & Secret Vault",
    description:
      "Enforce JSON schema validation, tenant allowlists, and masked credential management.",
    icon: Lock,
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Navbar */}
      <header className="border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center gap-2.5 font-semibold">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-600 text-white">
              <Bot className="h-5 w-5" aria-hidden="true" />
            </div>
            <span className="text-lg tracking-tight">AgentSphere</span>
          </Link>

          <nav className="flex items-center gap-3">
            <Link
              href="/login"
              className="rounded-xl px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              Sign in
            </Link>
            <Link
              href="/signup"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-700"
            >
              Get started
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </nav>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-slate-50 to-white py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3.5 py-1 text-xs font-semibold text-indigo-700">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              Enterprise AI Agent Control Plane
            </span>
            <h1 className="mt-6 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
              Orchestrate, govern, and observe production AI agents at scale
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-600">
              AgentSphere unifies agent authoring, prompt versioning, workflow
              orchestration, knowledge retrieval, and human-in-the-loop
              approvals inside a secure multi-tenant workspace.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link
                href="/signup"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700"
              >
                Create workspace
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-6 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50"
              >
                Sign in to console
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
              Built for high-trust AI engineering teams
            </h2>
            <p className="mt-3 text-sm text-slate-600 sm:text-base">
              Every module is designed with role-based access, tenant
              isolation, and end-to-end execution traceability.
            </p>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((feature) => {
              const Icon = feature.icon;
              return (
                <div
                  key={feature.title}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs transition-shadow hover:shadow-md"
                >
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-slate-900">
                    {feature.title}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">
                    {feature.description}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Architecture Overview */}
      <section className="border-t border-slate-200 bg-slate-50 py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
            <div>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900">
                Clean, decoupled three-tier architecture
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-600">
                AgentSphere separates the control-plane UI, multi-tenant API
                gateway, and Python AI execution engine so teams can scale
                inference and governance independently.
              </p>
              <ul className="mt-6 space-y-3 text-sm text-slate-700">
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    <strong>Web Console (Next.js App Router):</strong>{" "}
                    Accessible SaaS workspace with TanStack Query and Zod.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    <strong>Control API (Express + TypeScript):</strong>{" "}
                    Tenant-scoped RBAC, quotas, approvals, and audit logs.
                  </span>
                </li>
                <li className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    <strong>AI Engine (Python + FastAPI):</strong> Model
                    routing, RAG indexing, and step-by-step trace emission.
                  </span>
                </li>
              </ul>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="space-y-4 text-sm">
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                  <p className="font-semibold text-indigo-950">
                    1. Web Control Plane (`apps/web`)
                  </p>
                  <p className="mt-1 text-xs text-indigo-800">
                    Tenant Switcher • Agent Builder • Workflow Studio •
                    Approvals
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <p className="font-semibold text-slate-900">
                    2. Multi-Tenant API Gateway (`apps/api`)
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Auth &amp; RBAC • Tool Secret Vault • Quota Enforcement
                  </p>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <p className="font-semibold text-emerald-950">
                    3. AI Orchestration Engine (`apps/ai-engine`)
                  </p>
                  <p className="mt-1 text-xs text-emerald-800">
                    LLM Execution • Vector Retrieval • Trace &amp; Cost Telemetry
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200 bg-white py-8 text-center text-xs text-slate-500">
        AgentSphere &mdash; Multi-Tenant AI Agent Orchestration Platform
      </footer>
    </div>
  );
}
