export type ServiceStatus = "ok" | "degraded" | "down";

export interface HealthResponse {
  service: string;
  status: ServiceStatus;
}
