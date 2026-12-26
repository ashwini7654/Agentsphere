import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { UserRole } from "@agentsphere/shared";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";

export interface TokenPayload {
  sub: string;
  email: string;
  type: "access" | "refresh";
}

export interface AuthContext {
  userId: string;
  email: string;
  tenantId: string;
  role: UserRole;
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
  return jwt.sign({ sub: userId, email, type: "access" } satisfies TokenPayload, JWT_SECRET, {
    expiresIn: "15m",
  });
}

export function signRefreshToken(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email, type: "refresh" } satisfies TokenPayload, JWT_SECRET, {
    expiresIn: "7d",
  });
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
      const header = req.header("authorization");
      if (!header || !header.startsWith("Bearer ")) {
        throw new AppError(401, "UNAUTHORIZED", "Missing bearer token.");
      }

      const token = header.slice("Bearer ".length).trim();
      const payload = verifyJwt(token);
      if (payload.type !== "access") {
        throw new AppError(401, "UNAUTHORIZED", "Invalid access token type.");
      }

      const requestedTenantId = req.header("x-tenant-id")?.trim();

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
