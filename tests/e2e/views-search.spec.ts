import { test, expect, createUser, signIn, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "views");
});

test("journey 12a: save a list view and apply it again", async ({ page }) => {
  await signIn(page, user);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "Payment bug in checkout" });
  await createItemViaApi(page, key, { title: "Payment receipt email" });
  await createItemViaApi(page, key, { title: "Dark mode polish" });

  await page.goto(`/p/${key}/list`);
  const rows = page.locator("tbody tr").filter({ hasText: key });
  await expect(rows).toHaveCount(3);

  // Filter, then save it as a view
  await page.getByRole("textbox", { name: "Search tickets" }).fill("Payment");
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Views", exact: true }).click();
  await page.getByRole("menuitem", { name: "Save current view…" }).click();
  const dialog = page.getByRole("dialog", { name: "Save view" });
  await dialog.getByPlaceholder("e.g. My open bugs").fill("Payments");
  await dialog.getByRole("button", { name: "Save view" }).click();
  await expect(page.getByText("View saved")).toBeVisible();
  await expect(page.getByRole("button", { name: "Payments", exact: true })).toBeVisible();

  // Stop using it: everything shows again
  await page.getByRole("button", { name: "Payments", exact: true }).click();
  await page.getByRole("menuitem", { name: "Stop using this view" }).click();
  await page.getByRole("button", { name: "Clear search" }).click();
  await expect(rows).toHaveCount(3);

  // After a reload the view is still there and applies its filter
  await page.reload();
  await expect(rows).toHaveCount(3);
  await page.getByRole("button", { name: "Views", exact: true }).click();
  await page.getByRole("menuitem", { name: /Payments/ }).click();
  await expect(rows).toHaveCount(2);
  await expect(page.getByRole("textbox", { name: "Search tickets" })).toHaveValue("Payment");
  await expect(rows.filter({ hasText: "Dark mode polish" })).toHaveCount(0);
});

test("journey 12b: command menu finds a ticket by key and opens it", async ({ page }) => {
  await signIn(page, user);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "First ticket" });
  await createItemViaApi(page, key, { title: "Find me through search" });

  await page.goto("/my-work");
  await expect(page.locator("h1").first()).toBeVisible();
  await page.keyboard.press("Control+k");
  const menu = page.getByRole("dialog", { name: "Search Workloop" });
  await expect(menu).toBeVisible();
  await menu.getByPlaceholder("Search tickets by key or title, docs, projects…").fill(`${key}-2`);
  const hit = menu.getByRole("option").filter({ hasText: "Find me through search" });
  await expect(hit).toBeVisible();
  await expect(hit).toContainText(`${key}-2`);
  await page.keyboard.press("Enter");
  await expect(menu).toBeHidden();
  await expect(page).toHaveURL(new RegExp(`/p/${key}/items/2$`));
  await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Find me through search");
});
