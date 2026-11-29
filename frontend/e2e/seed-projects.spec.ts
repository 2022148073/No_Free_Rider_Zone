// Checks that each sample project (one per stage) opens the right screen from "Open project" on My Projects.
import { expect, test } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
  await page.getByRole("button", { name: "Explore without a wallet" }).click();
  await expect(page).toHaveURL(/\/projects$/);
});

const cases = [
  { name: "Marketing 201 - Team 1", url: /\/waiting$/, check: "Waiting for all deposits" },
  { name: "Data Science 301 - Team 2", url: /\/agreement$/, check: "Team agreement editor" },
  { name: "Design Thinking - Team 5", url: /\/signing$/, check: "Agreement signing" },
  { name: "Economics 210 - Team 4", url: /\/p-econ210-team4$/, check: "Task board" },
  { name: "History 150 - Team 6", url: /\/cleanup$/, check: "Task board" },
  { name: "Statistics 110 - Team 8", url: /\/settlement$/, check: "Settlement result" },
];

for (const c of cases) {
  test(`${c.name} opens its stage screen`, async ({ page }) => {
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name: c.name, level: 2 }) });
    await card.getByRole("link", { name: "Open project" }).click();
    await expect(page).toHaveURL(c.url);
    await expect(page.getByRole("heading", { name: c.check }).filter({ visible: true })).toBeVisible();
  });
}

test("seeded states are visible on their screens", async ({ page }) => {
  await page.goto("/projects/p-ds301-team2/agreement");
  await expect(page.getByText("⚠ Points must total 100").filter({ visible: true })).toBeVisible();

  await page.goto("/projects/p-design-team5/signing");
  await expect(page.getByTestId("sign-count").filter({ visible: true })).toHaveText("2 of 4 signed");

  await page.goto("/projects/p-econ210-team4");
  await expect(page.getByRole("button", { name: "1 review request" })).toBeVisible();
  await page.getByRole("link", { name: "Open Data analysis" }).click();
  await expect(page.getByRole("dialog").getByText("Changes requested:")).toBeVisible();

  await page.goto("/projects/p-hist150-team6/cleanup");
  await expect(page.getByRole("button", { name: "Open Essay draft" })).toBeVisible();

  await page.goto("/projects/p-stat110-team8/settlement");
  await expect(page.getByRole("columnheader", { name: "Unfinished share" })).toBeVisible();
  await expect(page.getByTestId("final-Taewoo").filter({ visible: true })).toHaveText("0");
});
