import type { NextFunction, Request, Response } from "express";
import { logError } from "./logger";

export class AppError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
  }
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId || "unknown";

  if (err instanceof AppError) {
    res.status(err.status).json({
      error: {
        code: err.code,
        message: err.message,
      },
      requestId,
    });
    return;
  }

  // Never leak internal error messages or stack traces
  logError("http.unhandled_error", {
    requestId,
    path: req.originalUrl,
    method: req.method,
    error: err instanceof Error ? err.message : "Unknown error",
  });
  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected internal error occurred.",
    },
    requestId,
  });
}
