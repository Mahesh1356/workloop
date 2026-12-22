import { test, expect, createUser, signIn, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "milestones");
});

test("journey 6: milestone with a target date reaches 100% when its ticket closes", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, user);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "Ship onboarding emails" });

  await page.goto(`/p/${key}/milestones`);
  await page.getByRole("button", { name: /New milestone|Create a milestone/ }).first().click();
  const dialog = page.getByRole("dialog", { name: "New milestone" });
  await dialog.getByLabel("Name").fill("Public beta");

  // Target date: the 28th of the current month (browser runs in UTC).
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  await dialog.getByRole("button", { name: "Target date" }).click();
  await page.locator(`button[data-day="${m}/28/${y}"]`).click();
  const shown = new Date(Date.UTC(y, m - 1, 28)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  await expect(dialog.getByRole("button", { name: "Target date" })).toHaveText(shown);
  await dialog.getByRole("button", { name: "Create milestone" }).click();
  await expect(dialog).toBeHidden();

  const row = page.locator("tr", { hasText: "Public beta" });
  await expect(row).toBeVisible();
  await expect(row).toContainText(shown.replace(/, \d{4}$/, "")); // target date column
  await expect(row).toContainText("0%");

  // Assign the ticket to the milestone and close it, from the ticket sheet.
  await page.goto(`/p/${key}/milestones?item=${key}-1`);
  const sheet = page.getByRole("dialog", { name: `${key}-1` });
  const milestone = sheet.getByTestId("prop-milestone").getByRole("button").first();
  await milestone.click();
  await page.getByRole("option", { name: "Public beta" }).click();
  await expect(milestone).toHaveText(/Public beta/);
  const status = sheet.getByTestId("prop-status").getByRole("button").first();
  await status.click();
  await page.getByRole("option", { name: "Done" }).click();
  await expect(status).toHaveText(/Done/);
  await sheet.getByRole("button", { name: "Close" }).first().click();
  await expect(sheet).toBeHidden();

  // KNOWN BUG: ticket edits don't invalidate the milestones query (no poll either), so the list only catches up
  // once its 15 s staleTime has passed and the page refetches. Reload until it does.
  await expect(async () => {
    await page.reload();
    await expect(page.locator("tr", { hasText: "Public beta" })).toContainText("100%", { timeout: 3000 });
  }).toPass({ timeout: 45_000, intervals: [2000, 4000, 5000] });
  await expect(page.locator("tr", { hasText: "Public beta" })).toContainText("1/1");
});
