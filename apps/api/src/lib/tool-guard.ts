import type { DbClient } from "../db/pool";
import { AppError } from "./errors";

export async function verifyToolAllowed(
  db: DbClient,
  tenantId: string,
  agentId: string,
  toolId: string
): Promise<void> {
  const toolRes = await db.query<{
    id: string;
    enabled_for_tenant: boolean;
  }>(
    `SELECT id, enabled_for_tenant
     FROM tool_definitions
     WHERE id = $1 AND tenant_id = $2`,
    [toolId, tenantId]
  );

  if (toolRes.rows.length === 0 || !toolRes.rows[0].enabled_for_tenant) {
    throw new AppError(
      403,
      "TOOL_NOT_ALLOWED",
      "Tool is not enabled or does not exist for this tenant."
    );
  }

  const permRes = await db.query<{ allowed: boolean }>(
    `SELECT allowed
     FROM agent_tool_permissions
     WHERE tenant_id = $1 AND agent_id = $2 AND tool_id = $3`,
    [tenantId, agentId, toolId]
  );

  if (permRes.rows.length === 0 || !permRes.rows[0].allowed) {
    throw new AppError(
      403,
      "TOOL_NOT_ALLOWED",
      "Agent does not have permission to execute this tool."
    );
  }
}
