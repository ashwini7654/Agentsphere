import { expect, test } from "@playwright/test";

test.describe("AgentSphere E2E User Journeys", () => {
  test("validates login form and renders signup RBAC roles", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: /sign in/i })).toBeVisible();

    await page.getByLabel(/email/i).fill("invalid-email");
    await page.getByLabel(/password/i).fill("123");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByRole("alert")).toBeVisible();

    await page.goto("/signup");
    await expect(page.getByRole("heading", { name: /create/i })).toBeVisible();
    const roleSelect = page.getByLabel(/role/i);
    await expect(roleSelect).toBeVisible();
  });

  test("completes signup and navigates core studio pages", async ({ page }) => {
    const suffix = Date.now().toString(36);
    await page.goto("/signup");

    await page.getByLabel(/full name/i).fill("E2E Operator");
    await page.getByLabel(/organization/i).fill(`E2E Org ${suffix}`);
    await page.getByLabel(/email/i).fill(`e2e-${suffix}@example.com`);
    await page.getByLabel(/password/i).fill("Password123!");
    await page.getByRole("button", { name: /create/i }).click();

    await page.waitForURL("**/dashboard", { timeout: 15_000 });
    await expect(page.getByRole("heading", { name: /dashboard/i })).toBeVisible();

    for (const route of [
      "/agents",
      "/prompts",
      "/tools",
      "/knowledge",
      "/workflows",
      "/executions",
      "/approvals",
      "/usage",
    ]) {
      await page.goto(route);
      await expect(page.locator("h1")).toBeVisible();
    }
  });
});
