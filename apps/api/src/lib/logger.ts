import type { NextFunction, Request, Response } from "express";
import { redactSensitiveData } from "./guardrails";

export type LogLevel = "info" | "warn" | "error";

function sanitizeValue(value: unknown): unknown {
  if (typeof value === "string") {
    return redactSensitiveData(value);
  }
  if (Array.isArray(value)) {
    return value.map(sanitizeValue);
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (/(password|secret|token|authorization|api_key|apikey)/i.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = sanitizeValue(v);
      }
    }
    return out;
  }
  return value;
}

export function writeLog(
  level: LogLevel,
  event: string,
  fields: Record<string, unknown> = {}
): void {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: "agentsphere-api",
    event,
    ...(sanitizeValue(fields) as Record<string, unknown>),
  };
  const line = JSON.stringify(entry);
  if (level === "error") {
    process.stderr.write(`${line}\n`);
  } else {
    process.stdout.write(`${line}\n`);
  }
}

export function logInfo(event: string, fields: Record<string, unknown> = {}): void {
  writeLog("info", event, fields);
}

export function logWarn(event: string, fields: Record<string, unknown> = {}): void {
  writeLog("warn", event, fields);
}

export function logError(event: string, fields: Record<string, unknown> = {}): void {
  writeLog("error", event, fields);
}

export function requestLoggerMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const startedAt = Date.now();
  res.on("finish", () => {
    if (process.env.NODE_ENV === "test") return;
    logInfo("http.request", {
      requestId: req.requestId,
      method: req.method,
      path: req.originalUrl,
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
      tenantId: req.auth?.tenantId ?? null,
    });
  });
  next();
}
