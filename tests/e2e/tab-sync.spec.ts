import { api, test, expect, createUser, signIn, type E2EUser } from "./fixtures";

let first: E2EUser;
let second: E2EUser;

test.beforeAll(async () => {
  first = await createUser("member", "tabone");
  second = await createUser("member", "tabtwo");
});

test("other tabs follow when someone signs in as another account, or signs out", async ({ page }) => {
  test.setTimeout(120_000);
  // Two tabs of one browser share the session cookie, like real tabs.
  await signIn(page, first);
  await expect(page.getByText(first.email)).toBeVisible();

  const other = await page.context().newPage();
  // Replace the shared session as the account-switch flow does, without broadcasting sign-out.
  await api(other).post("/auth/sign-out");
  await signIn(other, second);
  await expect(other.getByText(second.email)).toBeVisible();

  // The first tab reloads by itself as the new account, without a click.
  await expect(page.getByText(second.email)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(first.email)).toHaveCount(0);

  // Signing out in one tab sends the other to the sign-in page.
  await other.getByRole("button", { name: new RegExp(second.name) }).click();
  await other.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(other).toHaveURL(/\/sign-in/);
  await expect(page).toHaveURL(/\/sign-in/, { timeout: 15_000 });
  await other.close();
});
