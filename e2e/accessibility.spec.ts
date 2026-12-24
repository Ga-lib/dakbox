import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

test("every page passes the automatic accessibility check and fits the screen", async ({ page }) => {
  test.setTimeout(120_000);
  const check = async (path: string) => {
    await page.goto(path);
    const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
    expect.soft(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" | ")}`), path).toEqual([]);
    expect.soft(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${path} is too wide`).toBeLessThanOrEqual(0);
  };
  for (const path of ["/", "/docs", "/privacy", "/login", "/signup", "/thanks", "/nothing-here"]) await check(path);
  await page.goto("/login");
  await page.getByRole("button", { name: "Look around in the demo" }).click();
  await expect(page).toHaveURL(/\/app$/);
  const form = await page.locator("a[href^='/app/forms/f_']").last().getAttribute("href");
  await page.goto(form!);
  const message = await page.locator("a[href*='m=msg_']").first().getAttribute("href");
  for (const path of ["/app", "/app/forms", form!, message!, `${form}?tab=setup`, `${form}?tab=settings`, "/app/team", "/app/api-keys", "/app/billing", "/app/account", "/admin", "/admin/workspaces", "/admin/users", "/admin/activity"]) await check(path);
});
