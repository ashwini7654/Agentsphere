import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { UserRole } from "@agentsphere/shared";
import type { DbExecutor } from "../db/pool";
import { hashApiKey } from "../lib/crypto";
import { AppError } from "../lib/errors";

export interface TokenPayload {
  sub: string;
  email: string;
  type: "access" | "refresh";
  jti?: string;
}

export const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function hashToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

export interface AuthContext {
  userId: string;
  email: string;
  tenantId: string;
  role: UserRole;
  authType: "jwt" | "api_key";
  scopes: string[];
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const JWT_SECRET = process.env.JWT_SECRET || "dev-only-change-in-production";

export function signAccessToken(userId: string, email: string): string {
  return jwt.sign(
    { sub: userId, email, type: "access", jti: crypto.randomUUID() } satisfies TokenPayload,
    JWT_SECRET,
    { expiresIn: "15m" }
  );
}

export function signRefreshToken(userId: string, email: string): string {
  return jwt.sign(
    { sub: userId, email, type: "refresh", jti: crypto.randomUUID() } satisfies TokenPayload,
    JWT_SECRET,
    { expiresIn: "7d" }
  );
}

export function verifyJwt(token: string): TokenPayload {
  try {
    return jwt.verify(token, JWT_SECRET) as TokenPayload;
  } catch {
    throw new AppError(401, "UNAUTHORIZED", "Invalid or expired token.");
  }
}

export function createAuthMiddleware(db: DbExecutor) {
  return async function requireAuth(
    req: Request,
    _res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const apiKeyHeader = req.header("x-api-key")?.trim();
      const requestedTenantId = req.header("x-tenant-id")?.trim();

      if (apiKeyHeader) {
        const keyHash = hashApiKey(apiKeyHeader);
        const keyRes = await db.query<{
          id: string;
          tenant_id: string;
          created_by: string;
          scopes: string[];
          expires_at: string | null;
          revoked_at: string | null;
        }>(
          `SELECT id, tenant_id, created_by, scopes, expires_at, revoked_at
           FROM api_keys
           WHERE key_hash = $1`,
          [keyHash]
        );

        if (keyRes.rows.length === 0) {
          throw new AppError(401, "INVALID_API_KEY", "Invalid API key.");
        }

        const keyRecord = keyRes.rows[0];
        if (keyRecord.revoked_at) {
          throw new AppError(401, "API_KEY_REVOKED", "API key has been revoked.");
        }
        if (
          keyRecord.expires_at &&
          new Date(keyRecord.expires_at).getTime() <= Date.now()
        ) {
          throw new AppError(401, "API_KEY_EXPIRED", "API key has expired.");
        }
        if (requestedTenantId && requestedTenantId !== keyRecord.tenant_id) {
          throw new AppError(
            403,
            "FORBIDDEN",
            "API key is not authorized for the requested tenant."
          );
        }

        req.auth = {
          userId: keyRecord.created_by,
          email: "api-key@system",
          tenantId: keyRecord.tenant_id,
          role: "ai_builder",
          authType: "api_key",
          scopes: keyRecord.scopes ?? [],
        };
        next();
        return;
      }

      const header = req.header("authorization");
      if (!header || !header.startsWith("Bearer ")) {
        throw new AppError(
          401,
          "UNAUTHORIZED",
          "Missing bearer token or x-api-key header."
        );
      }

      const token = header.slice("Bearer ".length).trim();
      const payload = verifyJwt(token);
      if (payload.type !== "access") {
        throw new AppError(401, "UNAUTHORIZED", "Invalid access token type.");
      }

      const memberships = await db.query<{
        tenant_id: string;
        role: UserRole;
      }>(
        `SELECT tenant_id, role FROM memberships WHERE user_id = $1 ORDER BY created_at ASC`,
        [payload.sub]
      );

      if (memberships.rows.length === 0) {
        throw new AppError(403, "FORBIDDEN", "No tenant membership found.");
      }

      const match = requestedTenantId
        ? memberships.rows.find((m) => m.tenant_id === requestedTenantId)
        : memberships.rows[0];

      if (!match) {
        throw new AppError(
          403,
          "FORBIDDEN",
          "Access denied for the requested tenant."
        );
      }

      req.auth = {
        userId: payload.sub,
        email: payload.email,
        tenantId: match.tenant_id,
        role: match.role,
        authType: "jwt",
        scopes: ["*"],
      };
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireRole(...allowedRoles: UserRole[]) {
  return function roleGuard(
    req: Request,
    _res: Response,
    next: NextFunction
  ): void {
    if (!req.auth) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
      return;
    }
    if (req.auth.authType === "api_key") {
      next();
      return;
    }
    if (!allowedRoles.includes(req.auth.role)) {
      next(
        new AppError(
          403,
          "FORBIDDEN",
          "Insufficient permissions for this action."
        )
      );
      return;
    }
    next();
  };
}

export function requireScope(...requiredScopes: string[]) {
  return function scopeGuard(
    req: Request,
    _res: Response,
    next: NextFunction
  ): void {
    if (!req.auth) {
      next(new AppError(401, "UNAUTHORIZED", "Authentication required."));
      return;
    }
    if (req.auth.authType === "jwt" || req.auth.scopes.includes("*")) {
      next();
      return;
    }
    const hasScope = requiredScopes.some((scope) =>
      req.auth!.scopes.includes(scope)
    );
    if (!hasScope) {
      next(
        new AppError(
          403,
          "INSUFFICIENT_SCOPE",
          `API key lacks required scope: ${requiredScopes.join(" or ")}.`
        )
      );
      return;
    }
    next();
  };
}
