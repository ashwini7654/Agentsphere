"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AuthSession, Tenant, UserProfile } from "@agentsphere/shared";

interface AuthContextValue {
  session: AuthSession | null;
  user: UserProfile | null;
  tenants: Tenant[];
  activeTenant: Tenant | null;
  setActiveTenantId: (tenantId: string) => void;
  setSession: (session: AuthSession | null) => void;
  logout: () => void;
  isHydrated: boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const STORAGE_KEY = "agentsphere_session_v1";

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSessionState] = useState<AuthSession | null>(null);
  const [activeTenantId, setActiveTenantId] = useState<string>("");
  const [isHydrated, setIsHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AuthSession;
        setSessionState(parsed);
        setActiveTenantId(
          parsed.user.tenantId || parsed.tenants[0]?.id || ""
        );
      }
    } catch {
      window.localStorage.removeItem(STORAGE_KEY);
    } finally {
      setIsHydrated(true);
    }
  }, []);

  const setSession = (next: AuthSession | null) => {
    setSessionState(next);
    if (next) {
      setActiveTenantId(next.user.tenantId || next.tenants[0]?.id || "");
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    } else {
      setActiveTenantId("");
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  };

  const logout = () => {
    setSession(null);
  };

  const tenants = session?.tenants ?? [];
  const activeTenant =
    tenants.find((t) => t.id === activeTenantId) ?? tenants[0] ?? null;

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        tenants,
        activeTenant,
        setActiveTenantId,
        setSession,
        logout,
        isHydrated,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            retry: 1,
            staleTime: 30_000,
            refetchOnWindowFocus: false,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
