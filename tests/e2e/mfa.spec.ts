import { test, expect, createUser, clearSignInLimits, fillSignInForm, signIn, type E2EUser } from "./fixtures";
import { totp, totpWindow } from "./totp";

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "mfa");
});

test("journey 11: turn on two-step sign-in, sign out, sign in again with a code", async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page, user);
  await page.goto("/settings/profile#two-step");
  const section = page.locator("section#two-step");
  await section.getByRole("button", { name: "Set up" }).click();

  const dialog = page.getByRole("dialog", { name: "Set up two-step sign-in" });
  await expect(dialog.getByRole("img", { name: "QR code for your authenticator app" })).toBeVisible();
  await dialog.getByText("Can't scan? Enter this key instead").click();
  const secret = (await dialog.locator("details code").innerText()).trim();
  expect(secret).toMatch(/^[A-Z2-7]{16,}$/);

  const usedWindow = totpWindow();
  await dialog.locator("input[data-input-otp]").fill(totp(secret));
  await expect(page.getByText("Two-step sign-in is on")).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(section.getByRole("button", { name: "Turn off" })).toBeVisible();

  // Sign out
  await page.getByRole("button", { name: new RegExp(user.name) }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);

  // Password alone is not enough any more
  await clearSignInLimits();
  await fillSignInForm(page, user.email, user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/sign-in\/two-step/);
  await page.goto("/my-work");
  await expect(page).toHaveURL(/\/sign-in\/two-step/);
  await page.goto("/sign-in");
  await expect(page).toHaveURL(/\/sign-in\/two-step/);

  // A wrong code is refused
  const otp = page.locator("input[data-input-otp]");
  const good = totp(secret);
  const wrong = String((Number(good) + 1) % 1_000_000).padStart(6, "0");
  await otp.fill(wrong);
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in\/two-step/);

  // Use a fresh 30 s window so the code differs from the one used to turn it on (no replay).
  while (totpWindow() === usedWindow) await page.waitForTimeout(1000);
  await clearSignInLimits();
  await otp.fill("");
  await otp.fill(totp(secret));
  await expect(page).toHaveURL(/\/my-work/, { timeout: 30_000 });
  await expect(page.locator("h1").first()).toBeVisible();
});
