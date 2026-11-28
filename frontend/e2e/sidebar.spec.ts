// 사이드바(AppShell)만 검증한다. 전체 흐름은 demo-flow.spec.ts.
// 실행: pnpm exec playwright test e2e/sidebar.spec.ts
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Explore with a demo wallet" }).click();
  await expect(page).toHaveURL(/\/projects$/);
});

const sidebar = (page: import("@playwright/test").Page) => page.getByRole("complementary").first();

test("workspace nav has My Projects and Notifications, no Home", async ({ page }) => {
  const nav = sidebar(page);
  await expect(nav.getByRole("link", { name: "Home" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "My Projects" })).toHaveAttribute("aria-current", "page");
  // 배지 = 초대 1 + 내 검토 요청 1 (Economics 210 시드)
  await expect(nav.getByRole("link", { name: /Notifications/ })).toContainText("2");
});

test("nav links move between screens and update the active item", async ({ page }) => {
  const nav = sidebar(page);
  await nav.getByRole("link", { name: /Notifications/ }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(nav.getByRole("link", { name: /Notifications/ })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "My Projects" })).not.toHaveAttribute("aria-current", "page");

  await nav.getByRole("link", { name: "My Projects" }).click();
  await expect(page).toHaveURL(/\/projects$/);
});

test("project space filters apply to My Projects", async ({ page }) => {
  const nav = sidebar(page);
  await page.goto("/notifications");
  await nav.getByRole("button", { name: "Recruiting" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("button", { name: "Filter: Recruiting" })).toBeVisible();
});

test("How it works opens and closes a dialog", async ({ page }) => {
  await sidebar(page).getByRole("button", { name: "How it works" }).click();
  const dialog = page.getByRole("dialog", { name: "How it works" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Close" }).first().click();
  await expect(dialog).toBeHidden();
});

test("wallet menu disconnects back to S1", async ({ page }) => {
  const nav = sidebar(page);
  await nav.getByRole("button", { name: /Demo wallet/ }).click();
  await nav.getByRole("button", { name: "Disconnect" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("button", { name: "Connect wallet" })).toBeVisible();
});
