import type { Request, Response } from "express";

export interface PaginationMeta {
  page: number;
  limit: number;
  total?: number;
}

export function sendSuccess<T>(
  res: Response,
  data: T,
  meta: Record<string, unknown> = {},
  status = 200
): void {
  res.status(status).json({
    data,
    meta,
    requestId: res.req.requestId || "unknown",
  });
}

export function parsePagination(req: Request): {
  page: number;
  limit: number;
  offset: number;
} {
  const pageRaw = Number(req.query.page ?? 1);
  const limitRaw = Number(req.query.limit ?? 20);
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const limit =
    Number.isFinite(limitRaw) && limitRaw >= 1
      ? Math.min(100, Math.floor(limitRaw))
      : 20;
  return { page, limit, offset: (page - 1) * limit };
}
