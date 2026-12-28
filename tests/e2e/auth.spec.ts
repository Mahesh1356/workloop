import { test, expect, createUser, clearSignInLimits, fillSignInForm, signIn, type E2EUser } from "./fixtures";

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "signin");
});

test("journey 1: wrong password shows an error, right password lands on My work, sign out", async ({ page }) => {
  await clearSignInLimits();
  await page.goto("/sign-in");
  await fillSignInForm(page, user.email, "not-the-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);

  await page.getByLabel("Password").fill(user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/my-work/);
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page.getByText(user.email)).toBeVisible();

  await page.goto("/sign-in?next=%2Fprojects");
  await expect(page).toHaveURL(/\/projects$/);
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/my-work$/);
  await expect(page.getByText(user.email)).toBeVisible();

  // Sign out from the user menu in the sidebar footer.
  await page.getByRole("button", { name: new RegExp(user.name) }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();

  // The session is gone: protected pages bounce back to sign-in.
  await page.goto("/my-work");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fmy-work/);
});

test("signed-out visitors are sent to sign-in", async ({ page }) => {
  await page.goto("/projects");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("sign-in helper works for a fresh user", async ({ page }) => {
  await signIn(page, user);
});
