import bcrypt from "bcryptjs";
import { createPgExecutor } from "./pool";

async function seed() {
  const db = createPgExecutor();
  try {
    await db.withTransaction(async (tx) => {
      // 1. Subscription plans
      await tx.query(
        `INSERT INTO subscription_plans (name, monthly_token_quota, monthly_execution_quota, price_usd)
         VALUES
           ('Starter', 5000000, 25000, 49.00),
           ('Growth', 50000000, 250000, 249.00),
           ('Enterprise', 500000000, 2500000, 999.00)
         ON CONFLICT (name) DO NOTHING`
      );

      // 2. Two isolated tenants
      const tenantA = await tx.query<{ id: string }>(
        `INSERT INTO tenants (name, slug, plan)
         VALUES ('Acme AI Labs', 'acme-ai', 'Growth')
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`
      );
      const tenantB = await tx.query<{ id: string }>(
        `INSERT INTO tenants (name, slug, plan)
         VALUES ('Northstar Robotics', 'northstar-robotics', 'Starter')
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`
      );

      const acmeId = tenantA.rows[0].id;
      const northstarId = tenantB.rows[0].id;

      // 3. Seed users & memberships
      const passwordHash = await bcrypt.hash("AgentSphere123!", 10);

      const userA = await tx.query<{ id: string }>(
        `INSERT INTO users (name, email, password_hash)
         VALUES ('Maya Lin', 'maya@acme.ai', $1)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [passwordHash]
      );
      const userB = await tx.query<{ id: string }>(
        `INSERT INTO users (name, email, password_hash)
         VALUES ('Liam Vance', 'liam@northstar.io', $1)
         ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [passwordHash]
      );

      const mayaId = userA.rows[0].id;
      const liamId = userB.rows[0].id;

      await tx.query(
        `INSERT INTO memberships (tenant_id, user_id, role)
         VALUES ($1, $2, 'org_owner'), ($3, $4, 'org_owner')
         ON CONFLICT (tenant_id, user_id) DO NOTHING`,
        [acmeId, mayaId, northstarId, liamId]
      );

      // 4. Sample agents for each tenant
      const agentA = await tx.query<{ id: string }>(
        `INSERT INTO agents (tenant_id, name, description, system_prompt, model, temperature, max_steps, status, created_by)
         VALUES ($1, 'Support Triage Agent', 'Routes incoming customer tickets with SLA checks', 'You are a meticulous enterprise support triage agent.', 'gpt-4o', 0.20, 12, 'active', $2)
         ON CONFLICT (tenant_id, name) DO UPDATE SET status = EXCLUDED.status
         RETURNING id`,
        [acmeId, mayaId]
      );

      await tx.query(
        `INSERT INTO agents (tenant_id, name, description, system_prompt, model, temperature, max_steps, status, created_by)
         VALUES ($1, 'Telemetry Anomaly Agent', 'Monitors fleet sensor logs for anomalies', 'You analyze industrial robotics telemetry safely.', 'claude-3.5-sonnet', 0.10, 8, 'active', $2)
         ON CONFLICT (tenant_id, name) DO UPDATE SET status = EXCLUDED.status`,
        [northstarId, liamId]
      );

      // 5. Prompt versions
      await tx.query(
        `INSERT INTO prompt_versions (tenant_id, agent_id, name, version, content, is_production, author_id)
         VALUES
           ($1, $2, 'triage-system', 'v1.0.0', 'Classify ticket priority and route to tier-2.', FALSE, $3),
           ($1, $2, 'triage-system', 'v1.1.0', 'Classify ticket priority, verify SLA tier, and route with justification.', TRUE, $3)
         ON CONFLICT (tenant_id, name, version) DO NOTHING`,
        [acmeId, agentA.rows[0].id, mayaId]
      );

      // 6. Tools
      await tx.query(
        `INSERT INTO tool_definitions (tenant_id, name, description, json_schema, enabled_for_tenant)
         VALUES
           ($1, 'jira_ticket', 'Create or update Jira support tickets', '{"type":"object","properties":{"project":{"type":"string"},"summary":{"type":"string"}},"required":["project","summary"]}'::jsonb, TRUE),
           ($2, 'fleet_status', 'Query robotics fleet health', '{"type":"object","properties":{"region":{"type":"string"}},"required":["region"]}'::jsonb, TRUE)
         ON CONFLICT (tenant_id, name) DO NOTHING`,
        [acmeId, northstarId]
      );

      // 7. Usage ledger
      await tx.query(
        `INSERT INTO token_usage_ledger (tenant_id, model, prompt_tokens, completion_tokens, total_tokens, cost_usd)
         VALUES
           ($1, 'gpt-4o', 12000, 4500, 16500, 0.125000),
           ($2, 'claude-3.5-sonnet', 8000, 2200, 10200, 0.084000)`,
        [acmeId, northstarId]
      );
    });

    console.log("Seed completed successfully with 2 isolated tenants.");
  } finally {
    await db.close();
  }
}

seed().catch((err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
