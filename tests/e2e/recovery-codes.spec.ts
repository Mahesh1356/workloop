import { test, expect, createUser, clearSignInLimits, fillSignInForm, signIn, type E2EUser } from "./fixtures";

// Forgot password with a recovery code (WL-74): make codes in Profile, then use one
// from the sign-in page's "Forgot password?" link and sign in with the new password.
let user: E2EUser;
const NEW_PASSWORD = "recovered-password-123";

test.beforeAll(async () => {
  user = await createUser("member", "recovery");
});

test("make recovery codes, then reset a forgotten password with one", async ({ page, browser }) => {
  await signIn(page, user);
  await page.goto("/settings/profile");
  const section = page.locator("#recovery-codes");
  await expect(section.getByText("Not set up")).toBeVisible();
  await section.getByRole("button", { name: "Make recovery codes" }).click();
  await page.getByLabel("Current password").last().fill(user.password);
  await page.getByRole("button", { name: "Make codes" }).click();

  const list = page.getByRole("list", { name: "Recovery codes" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  const code = (await list.getByRole("listitem").first().textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  await page.getByRole("button", { name: "I saved them" }).click();
  await expect(section.getByText("10 of 10 left")).toBeVisible();

  // A fresh browser: someone who forgot their password.
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await clearSignInLimits();
  await p2.goto("/sign-in");
  await p2.getByRole("link", { name: "Forgot password?" }).click();
  await expect(p2).toHaveURL(/\/forgot-password/);
  await expect(p2.getByRole("link", { name: "Step-by-step guide" })).toHaveAttribute("href", "https://workloop.seozial.com/docs/reset-password");

  await p2.waitForLoadState("load");
  await p2.getByLabel("Email").fill(user.email);
  await p2.getByLabel("Recovery code").fill("AAAAA-AAAAA");
  await p2.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await p2.getByLabel("Repeat new password").fill(NEW_PASSWORD);
  await p2.getByRole("button", { name: "Set new password" }).click();
  await expect(p2.getByRole("alert")).toContainText("don't match");

  await p2.getByLabel("Recovery code").fill(code.toLowerCase());
  await p2.getByRole("button", { name: "Set new password" }).click();
  await expect(p2.getByText("Password changed")).toBeVisible();
  await expect(p2.getByText("You have 9 recovery codes left.", { exact: false })).toBeVisible();

  await p2.getByRole("link", { name: "Sign in" }).click();
  await clearSignInLimits();
  await fillSignInForm(p2, user.email, NEW_PASSWORD);
  await p2.getByRole("button", { name: "Sign in" }).click();
  await expect(p2).toHaveURL(/\/my-work/);
  await ctx.close();
});
