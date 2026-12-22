import { suggestKey } from "../../src/lib/shared/schemas";
import { test, expect, createUser, signIn, uniqueKey, type E2EUser } from "./fixtures";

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
