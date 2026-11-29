// Full S1 → S16 flow (guest mode). Checks that each step moves to the next screen.
import { expect, test, type Page } from "@playwright/test";

const dialog = (page: Page) => page.getByRole("dialog");
// Next 16 keeps pages you leave in the DOM, hidden by <Activity>. Find only visible elements so hidden copies do not match
const testId = (page: Page, id: string) => page.getByTestId(id).filter({ visible: true });
const text = (page: Page, t: string | RegExp) => page.getByText(t).filter({ visible: true });

test.beforeEach(async ({ page }) => {
  // Start every test from the sample state
  await page.goto("/");
  await page.evaluate(() => window.localStorage.clear());
  await page.reload();
});

test("S1 → S16 full demo flow", async ({ page }) => {
  // S1 Connect wallet → S2
  await expect(page.getByRole("heading", { name: "No Free Rider Zone" })).toBeVisible();
  await page.getByRole("button", { name: "Explore without a wallet" }).click();
  await expect(page).toHaveURL(/\/projects$/);

  // S2 My Projects
  await expect(text(page, "invited you to")).toBeVisible();

  // S3 Create project → invite link → S5 (new project)
  await page.getByRole("link", { name: "Start a new project" }).click();
  await expect(page).toHaveURL(/\/projects\/new$/);
  await expect(dialog(page).getByRole("heading", { name: "Create project" })).toBeVisible();
  await page.getByLabel("Project name").fill("E2E Studio - Team 1");
  await page.getByRole("button", { name: "Increase team size" }).click();
  await expect(testId(page, "pool-amount")).toHaveText("50 USDC");
  await page.getByRole("button", { name: "Create and get invite link" }).click();
  await expect(dialog(page).getByRole("heading", { name: "Project created" })).toBeVisible();
  await page.getByRole("button", { name: "Open waiting room" }).click();
  await expect(page).toHaveURL(/\/waiting$/);
  await expect(page.getByRole("heading", { name: "Waiting for all deposits" })).toBeVisible();
  await page.getByRole("button", { name: "Simulate remaining deposits" }).click();
  await expect(page.getByRole("heading", { name: "Ready to write your agreement" })).toBeVisible();

  // S2 → S4 Invitation
  await page.getByRole("complementary").getByRole("link", { name: "My Projects" }).click();
  // Next 16 keeps the previous page hidden in the DOM (Activity), so use getByRole (visible elements) instead of getByText
  await expect(page.getByRole("heading", { name: "E2E Studio - Team 1", level: 2 })).toBeVisible();
  await expect(text(page, "7 days left").first()).toBeVisible();
  await page.getByRole("link", { name: "View invitation" }).click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(page.getByRole("heading", { name: "You're invited" })).toBeVisible();
  await expect(text(page, "3/4 joined")).toBeVisible();
  await page.getByRole("button", { name: "Join with 10 USDC deposit" }).click();

  // S5 Waiting room
  await expect(page).toHaveURL(/\/projects\/p-b101-team3\/waiting$/);
  await expect(page.getByRole("heading", { name: "Ready to write your agreement" })).toBeVisible();

  // S6 My working style
  await page.getByRole("link", { name: "Add my working style →" }).click();
  await expect(page).toHaveURL(/\/waiting\/style$/);
  await expect(dialog(page).getByRole("heading", { name: "My working style" })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(page).toHaveURL(/\/waiting$/);
  await expect(page.getByRole("link", { name: "Edit my working style →" })).toBeVisible();

  // S5 → S7 Agreement editor
  await page.getByRole("button", { name: "Write team agreement" }).click();
  await expect(page).toHaveURL(/\/agreement$/);
  await expect(page.getByRole("heading", { name: "Team agreement editor" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Send signature request" })).toBeDisabled();

  // S8 Draft with AI (setup)
  await page.getByRole("link", { name: "Draft with AI" }).click();
  await expect(page).toHaveURL(/\/agreement\/draft$/);
  await expect(dialog(page).getByRole("heading", { name: "Draft with AI" })).toBeVisible();
  await dialog(page).getByText("Match strengths").click();
  await dialog(page).getByRole("button", { name: "Generate draft" }).click();

  // S9 AI draft result
  await expect(page).toHaveURL(/\/agreement\/draft\/result$/);
  await expect(dialog(page).getByRole("heading", { name: "AI draft result" })).toBeVisible();
  await expect(testId(page, "draft-total")).toContainText("100 points · Match strengths");
  await dialog(page).getByRole("button", { name: "Use this draft" }).click();

  // S7 → S10 signing
  await expect(page).toHaveURL(/\/agreement$/);
  await expect(testId(page, "points-total")).toHaveText("100");
  await page.getByRole("button", { name: "Send signature request" }).click();
  await dialog(page).getByRole("button", { name: "Send request" }).click();
  await expect(page).toHaveURL(/\/signing$/);
  await expect(testId(page, "sign-count")).toHaveText("2 of 4 signed");
  await page.getByRole("button", { name: "Agree and sign" }).click();
  await dialog(page).getByRole("button", { name: "Confirm signature" }).click();
  await expect(testId(page, "sign-count")).toHaveText("3 of 4 signed");
  await page.getByRole("button", { name: "Simulate remaining signatures" }).click();
  await page.getByRole("link", { name: "Open project dashboard" }).click();

  // S11 Project dashboard
  await expect(page).toHaveURL(/\/projects\/p-b101-team3$/);
  await expect(page.getByRole("heading", { name: "Task board" })).toBeVisible();
  await expect(page.getByRole("button", { name: "1 review request" })).toBeVisible();

  // S13 Review submission (Junho's Research)
  await page.getByRole("link", { name: "Open Research" }).click();
  await expect(page).toHaveURL(/\/tasks\/[^/]+\/review$/);
  await expect(dialog(page).getByRole("heading", { name: "Research", level: 2 })).toBeVisible();
  await dialog(page).getByRole("button", { name: "Approve" }).click();
  await expect(dialog(page).getByRole("alert")).toHaveText("Check all agreed criteria before approving.");
  for (const box of await dialog(page).getByRole("checkbox").all()) await box.check();
  await dialog(page).getByRole("button", { name: "Approve" }).click();
  await expect(dialog(page).getByText("Threshold met — the task is done")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Back to board" }).click();
  await expect(page).toHaveURL(/\/projects\/p-b101-team3$/);

  // S12 Task detail and submission (my Written report)
  await page.getByRole("link", { name: "Open Written report" }).click();
  await expect(page).toHaveURL(/\/tasks\/[^/]+$/);
  await dialog(page).getByRole("button", { name: "Start task" }).click();
  await submitEvidence(page, "https://docs.example/written-report");
  await expect(page).toHaveURL(/\/projects\/p-b101-team3$/);
  await page.getByRole("link", { name: "Open Written report" }).click();
  await dialog(page).getByRole("button", { name: "Simulate teammate reviews" }).click();
  await expect(dialog(page).getByText(/Approved by/)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Close" }).click();

  // S11 → S14 Cleanup period
  await page.getByRole("button", { name: "Fast-forward to deadline" }).click();
  await dialog(page).getByRole("button", { name: "Start cleanup period" }).click();
  await expect(page).toHaveURL(/\/cleanup$/);
  await expect(text(page, "Cleanup period.")).toBeVisible();
  await page.getByRole("button", { name: "Open Presentation and rehearsal" }).click();
  await dialog(page).getByRole("button", { name: "Take over" }).click();
  await page.getByRole("button", { name: "Confirm take over" }).click();
  await expect(text(page, "You took over Presentation and rehearsal")).toBeVisible();

  // Submit the taken-over task (S12)
  await page.getByRole("link", { name: "Open Presentation and rehearsal" }).click();
  await submitEvidence(page, "https://docs.example/rehearsal");
  await expect(page).toHaveURL(/\/cleanup$/);
  await page.getByRole("link", { name: "Open Presentation and rehearsal" }).click();
  await dialog(page).getByRole("button", { name: "Simulate teammate reviews" }).click();
  await dialog(page).getByRole("button", { name: "Close" }).click();

  // S14 → S15 Settlement
  await page.getByRole("button", { name: "End cleanup & settle" }).click();
  await dialog(page).getByRole("button", { name: "Settle project" }).click();
  await expect(page).toHaveURL(/\/settlement$/);
  await expect(page.getByRole("heading", { name: "Settlement result" })).toBeVisible();
  await expect(testId(page, "my-payout")).toHaveText("20 USDC");
  await expect(testId(page, "final-Taewoo")).toHaveText("0");
  await page.getByRole("button", { name: "Receive to my wallet" }).click();
  await dialog(page).getByRole("button", { name: "Confirm receipt" }).click();
  await expect(page.getByRole("button", { name: "Received" })).toBeDisabled();

  // S16 Contribution report
  await page.getByRole("link", { name: "View contribution report" }).click();
  await expect(page).toHaveURL(/\/report$/);
  await expect(page.getByRole("heading", { name: "Task history and evidence" })).toBeVisible();
  await expect(text(page, "25 own + 25 takeover points")).toBeVisible();
  await page.getByRole("link", { name: "Back to settlement" }).click();
  await expect(page).toHaveURL(/\/settlement$/);
});

test("state survives a reload and the wallet guard redirects to S1", async ({ page }) => {
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/$/);
  await page.getByRole("button", { name: "Explore without a wallet" }).click();
  await page.getByRole("link", { name: "View invitation" }).click();
  await page.getByRole("button", { name: "Join with 10 USDC deposit" }).click();
  await expect(page).toHaveURL(/\/waiting$/);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Ready to write your agreement" })).toBeVisible();
});

async function submitEvidence(page: Page, url: string) {
  const d = dialog(page);
  await expect(d.getByRole("heading", { level: 2 })).toBeVisible();
  await d.getByRole("button", { name: "Submit" }).click();
  await expect(d.getByRole("alert")).toHaveText("Add an evidence link or attach a file before submitting.");
  await d.getByLabel("Evidence link URL").fill(url);
  for (const box of await d.getByRole("checkbox").all()) await box.check();
  await d.getByLabel("One-line note").fill("Ready for team review.");
  await d.getByRole("button", { name: "Submit" }).click();
}
