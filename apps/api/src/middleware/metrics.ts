import type { NextFunction, Request, Response } from "express";

const metricsState = {
  requestsTotal: 0,
  errorsTotal: 0,
  durationMsSum: 0,
  durationMsCount: 0,
};

export function metricsMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const start = Date.now();

  res.on("finish", () => {
    const durationMs = Date.now() - start;
    metricsState.requestsTotal += 1;
    metricsState.durationMsSum += durationMs;
    metricsState.durationMsCount += 1;

    if (res.statusCode >= 400) {
      metricsState.errorsTotal += 1;
    }

    if (process.env.NODE_ENV !== "test") {
      console.log(
        JSON.stringify({
          level: res.statusCode >= 500 ? "error" : "info",
          timestamp: new Date().toISOString(),
          requestId: req.requestId || "unknown",
          method: req.method,
          path: req.originalUrl,
          status: res.statusCode,
          durationMs,
        })
      );
    }
  });

  next();
}

export function renderPrometheusMetrics(): string {
  return [
    "# HELP agentsphere_http_requests_total Total HTTP requests handled",
    "# TYPE agentsphere_http_requests_total counter",
    `agentsphere_http_requests_total ${metricsState.requestsTotal}`,
    "# HELP agentsphere_http_errors_total Total HTTP 4xx/5xx responses",
    "# TYPE agentsphere_http_errors_total counter",
    `agentsphere_http_errors_total ${metricsState.errorsTotal}`,
    "# HELP agentsphere_http_request_duration_ms_sum Sum of HTTP request durations in ms",
    "# TYPE agentsphere_http_request_duration_ms_sum counter",
    `agentsphere_http_request_duration_ms_sum ${metricsState.durationMsSum}`,
    "# HELP agentsphere_http_request_duration_ms_count Count of HTTP requests timed",
    "# TYPE agentsphere_http_request_duration_ms_count counter",
    `agentsphere_http_request_duration_ms_count ${metricsState.durationMsCount}`,
    "",
  ].join("\n");
}
