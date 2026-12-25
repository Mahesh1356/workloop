import { suggestKey } from "../../src/lib/shared/schemas";
import { test, expect, createItemViaApi, createProjectViaApi, createUser, signIn, uniqueKey, type E2EUser } from "./fixtures";

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "projects");
});

test("journey 2: create a Scrum project in the New project dialog and land on its board", async ({ page }) => {
  await signIn(page, user);
  await page.getByRole("button", { name: "New project" }).click();
  const dialog = page.getByRole("dialog", { name: "New project" });
  await expect(dialog).toBeVisible();

  // The key follows the name until it is edited.
  const name = `Mobile App ${uniqueKey("")}`;
  await dialog.getByLabel("Name").fill(name);
  await expect(dialog.getByLabel("Ticket key")).toHaveValue(suggestKey(name));
  const key = uniqueKey("M");
  await dialog.getByLabel("Ticket key").fill(key.toLowerCase());
  await expect(dialog.getByLabel("Ticket key")).toHaveValue(key);
  await expect(dialog.getByText(`${key}-12`)).toBeVisible();

  await dialog.getByRole("radio", { name: /Scrum/ }).click();
  await expect(dialog.getByRole("radio", { name: /Scrum/ })).toHaveAttribute("data-state", "checked");
  await dialog.getByRole("button", { name: "Create project" }).click();

  await expect(page).toHaveURL(new RegExp(`/p/${key}/board`));
  await expect(page.getByRole("heading", { name: "Board", level: 1 })).toBeVisible();
  // A new Scrum project has no running sprint yet.
  await expect(page.getByText("No sprint is running")).toBeVisible();
  // It shows up in the sidebar.
  await expect(page.getByRole("button", { name }).first()).toBeVisible();
});

test("overview: Recent activity shows the latest 10; Show more opens the full history in a side panel, a page at a time", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, user);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  // More than one page of the panel (30 at a time).
  for (let i = 1; i <= 35; i++) await createItemViaApi(page, key, { title: `Activity ticket ${i} with a long title that wraps onto a second line in the card` });

  await page.goto(`/p/${key}`);
  const card = page.locator('[data-slot="card"]', { hasText: "Recent activity" });
  await expect(card.getByRole("listitem")).toHaveCount(10, { timeout: 20_000 });
  await expect(card.getByText(`${key}-35`)).toBeVisible();

  await card.getByRole("button", { name: "Show more" }).click();
  const panel = page.getByTestId("activity-panel");
  await expect(panel.getByRole("heading", { name: "Activity" })).toBeVisible();
  await expect(panel.getByRole("listitem")).toHaveCount(30, { timeout: 20_000 });
  await panel.getByRole("button", { name: "Show more" }).click();
  await expect(panel.getByRole("link", { name: new RegExp(`^${key}-1 `) }).first()).toBeVisible({ timeout: 20_000 });
  await expect(panel.getByText("That's everything.")).toBeVisible();
  expect(await panel.getByRole("listitem").count()).toBeGreaterThan(30);

  // A ticket opens in its own side panel and the activity panel closes.
  await panel.getByRole("link", { name: new RegExp(`^${key}-35 `) }).first().click();
  await expect(panel).toBeHidden();
  await expect(page.getByRole("dialog").getByText("Activity ticket 35", { exact: false }).first()).toBeVisible();
});
