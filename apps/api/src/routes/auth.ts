import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { USER_ROLES } from "@agentsphere/shared";
import type { DbExecutor } from "../db/pool";
import { AppError } from "../lib/errors";
import { sendSuccess } from "../lib/response";
import { validateBody } from "../lib/validate";
import {
  createAuthMiddleware,
  hashToken,
  REFRESH_TOKEN_TTL_MS,
  signAccessToken,
  signRefreshToken,
  verifyJwt,
} from "../middleware/auth";

const signupSchema = z.object({
  name: z.string().trim().min(2),
  organizationName: z.string().trim().min(2),
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(8),
  role: z.enum(USER_ROLES).default("org_owner"),
});

const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

const logoutSchema = z.object({
  refreshToken: z.string().min(1).optional(),
  all: z.boolean().optional(),
});

export function createAuthRouter(db: DbExecutor): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.post("/signup", async (req, res, next) => {
    try {
      const body = validateBody(signupSchema, req.body);

      const existing = await db.query<{ id: string }>(
        "SELECT id FROM users WHERE email = $1",
        [body.email]
      );
      if (existing.rows.length > 0) {
        throw new AppError(
          409,
          "EMAIL_ALREADY_EXISTS",
          "An account with this email already exists."
        );
      }

      const passwordHash = await bcrypt.hash(body.password, 10);
      const slugBase = body.organizationName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
      const slug = `${slugBase || "org"}-${Date.now().toString(36)}`;

      const created = await db.withTransaction(async (tx) => {
        const tenantRes = await tx.query<{
          id: string;
          name: string;
          slug: string;
          plan: "Starter" | "Growth" | "Enterprise";
        }>(
          `INSERT INTO tenants (name, slug, plan)
           VALUES ($1, $2, 'Starter')
           RETURNING id, name, slug, plan`,
          [body.organizationName, slug]
        );
        const tenant = tenantRes.rows[0];

        const userRes = await tx.query<{
          id: string;
          name: string;
          email: string;
        }>(
          `INSERT INTO users (name, email, password_hash)
           VALUES ($1, $2, $3)
           RETURNING id, name, email`,
          [body.name, body.email, passwordHash]
        );
        const user = userRes.rows[0];

        await tx.query(
          `INSERT INTO memberships (tenant_id, user_id, role)
           VALUES ($1, $2, $3)`,
          [tenant.id, user.id, body.role]
        );

        await tx.query(
          `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, request_id)
           VALUES ($1, $2, 'auth.signup', 'user', $3, $4)`,
          [tenant.id, user.id, user.id, req.requestId]
        );

        return { tenant, user };
      });

      const accessToken = signAccessToken(created.user.id, created.user.email);
      const refreshToken = signRefreshToken(
        created.user.id,
        created.user.email
      );
      const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString();

      await db.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [created.user.id, hashToken(refreshToken), expiresAt]
      );

      sendSuccess(
        res,
        {
          accessToken,
          refreshToken,
          user: {
            id: created.user.id,
            name: created.user.name,
            email: created.user.email,
            role: body.role,
            tenantId: created.tenant.id,
          },
          tenants: [created.tenant],
        },
        {},
        201
      );
    } catch (err) {
      next(err);
    }
  });

  router.post("/login", async (req, res, next) => {
    try {
      const body = validateBody(loginSchema, req.body);

      const userRes = await db.query<{
        id: string;
        name: string;
        email: string;
        password_hash: string;
        is_active: boolean;
      }>(
        `SELECT id, name, email, password_hash, is_active
         FROM users WHERE email = $1`,
        [body.email]
      );

      if (userRes.rows.length === 0) {
        throw new AppError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password."
        );
      }

      const user = userRes.rows[0];
      if (!user.is_active) {
        throw new AppError(403, "ACCOUNT_DISABLED", "Account is disabled.");
      }

      const valid = await bcrypt.compare(body.password, user.password_hash);
      if (!valid) {
        throw new AppError(
          401,
          "INVALID_CREDENTIALS",
          "Invalid email or password."
        );
      }

      const memberships = await db.query<{
        id: string;
        name: string;
        slug: string;
        plan: "Starter" | "Growth" | "Enterprise";
        role: string;
      }>(
        `SELECT t.id, t.name, t.slug, t.plan, m.role
         FROM memberships m
         JOIN tenants t ON t.id = m.tenant_id
         WHERE m.user_id = $1
         ORDER BY m.created_at ASC`,
        [user.id]
      );

      if (memberships.rows.length === 0) {
        throw new AppError(403, "NO_TENANT", "User has no tenant membership.");
      }

      const primary = memberships.rows[0];
      const accessToken = signAccessToken(user.id, user.email);
      const refreshToken = signRefreshToken(user.id, user.email);
      const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString();

      await db.query(
        `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
         VALUES ($1, $2, $3)`,
        [user.id, hashToken(refreshToken), expiresAt]
      );

      sendSuccess(res, {
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: primary.role,
          tenantId: primary.id,
        },
        tenants: memberships.rows.map((m) => ({
          id: m.id,
          name: m.name,
          slug: m.slug,
          plan: m.plan,
        })),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post("/refresh", async (req, res, next) => {
    try {
      const body = validateBody(refreshSchema, req.body);
      const payload = verifyJwt(body.refreshToken);
      if (payload.type !== "refresh") {
        throw new AppError(401, "UNAUTHORIZED", "Invalid refresh token.");
      }

      const tokenHash = hashToken(body.refreshToken);
      const stored = await db.query<{
        id: string;
        user_id: string;
        expires_at: string;
        revoked_at: string | null;
      }>(
        `SELECT id, user_id, expires_at, revoked_at
         FROM refresh_tokens
         WHERE token_hash = $1`,
        [tokenHash]
      );

      if (stored.rows.length === 0) {
        throw new AppError(
          401,
          "REFRESH_TOKEN_INVALID",
          "Refresh token not recognized."
        );
      }

      const record = stored.rows[0];
      if (record.revoked_at) {
        // Reuse detection: revoke all active refresh tokens for this user
        await db.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW()
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [record.user_id]
        );
        throw new AppError(
          401,
          "REFRESH_TOKEN_REVOKED",
          "Refresh token has been revoked."
        );
      }

      if (new Date(record.expires_at).getTime() <= Date.now()) {
        throw new AppError(
          401,
          "REFRESH_TOKEN_EXPIRED",
          "Refresh token has expired."
        );
      }

      const accessToken = signAccessToken(payload.sub, payload.email);
      const nextRefreshToken = signRefreshToken(payload.sub, payload.email);
      const nextHash = hashToken(nextRefreshToken);
      const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString();

      await db.withTransaction(async (tx) => {
        await tx.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW(), replaced_by_hash = $2
           WHERE id = $1`,
          [record.id, nextHash]
        );
        await tx.query(
          `INSERT INTO refresh_tokens (user_id, token_hash, expires_at)
           VALUES ($1, $2, $3)`,
          [record.user_id, nextHash, expiresAt]
        );
      });

      sendSuccess(res, { accessToken, refreshToken: nextRefreshToken });
    } catch (err) {
      next(err);
    }
  });

  router.post("/logout", requireAuth, async (req, res, next) => {
    try {
      const body = validateBody(logoutSchema, req.body ?? {});

      if (body.refreshToken && !body.all) {
        await db.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW()
           WHERE token_hash = $1 AND user_id = $2 AND revoked_at IS NULL`,
          [hashToken(body.refreshToken), req.auth!.userId]
        );
      } else {
        await db.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW()
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [req.auth!.userId]
        );
      }

      await db.query(
        `INSERT INTO audit_logs (tenant_id, actor_user_id, action, resource_type, resource_id, request_id)
         VALUES ($1, $2, 'auth.logout', 'user', $3, $4)`,
        [req.auth!.tenantId, req.auth!.userId, req.auth!.userId, req.requestId]
      );
      sendSuccess(res, { loggedOut: true });
    } catch (err) {
      next(err);
    }
  });

  router.get("/me", requireAuth, async (req, res, next) => {
    try {
      const userRes = await db.query<{
        id: string;
        name: string;
        email: string;
      }>("SELECT id, name, email FROM users WHERE id = $1", [
        req.auth!.userId,
      ]);

      if (userRes.rows.length === 0) {
        throw new AppError(404, "NOT_FOUND", "User not found.");
      }

      sendSuccess(res, {
        user: {
          ...userRes.rows[0],
          role: req.auth!.role,
          tenantId: req.auth!.tenantId,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
