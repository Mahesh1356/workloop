import type { Page } from "@playwright/test";
import { test, expect, createUser, clearSignInLimits, fillSignInForm, signIn, type E2EUser } from "./fixtures";

// Recovery codes (WL-74): saving codes is required before using Workloop, and a code
// resets a forgotten password from the sign-in page's "Forgot password?" link.
const NEW_PASSWORD = "recovered-password-123";

/** Save the codes on screen (download + tick) and return the first one. */
async function saveCodes(page: Page, continueLabel: string) {
  const list = page.getByRole("list", { name: "Recovery codes" });
  await expect(list.getByRole("listitem")).toHaveCount(10);
  const code = (await list.getByRole("listitem").first().textContent())!.trim();
  expect(code).toMatch(/^[A-Z2-9]{5}-[A-Z2-9]{5}$/);
  const go = page.getByRole("button", { name: continueLabel });
  await expect(go).toBeDisabled();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toBe("workloop-recovery-codes.txt");
  await expect(go).toBeDisabled();
  await page.getByLabel(/I saved my recovery codes/).check();
  await go.click();
  return code;
}

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "recovery", { recoveryCodes: false });
});

test("people without codes must save them, then a code resets a forgotten password", async ({ page, browser }) => {
  await signIn(page, user, { expectPath: /\/my-work/ });
  await expect(page.getByText("Save your recovery codes")).toBeVisible();
  await page.getByLabel("Your password").fill(user.password);
  await page.getByRole("button", { name: "Make recovery codes" }).click();
  const code = await saveCodes(page, "Continue to Workloop");
  await expect(page.locator("h1").first()).toBeVisible();

  await page.goto("/settings/profile");
  await expect(page.locator("#recovery-codes").getByText("10 of 10 left")).toBeVisible();

  // A fresh browser: someone who forgot their password.
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await clearSignInLimits();
  await p2.goto("/sign-in");
  await p2.getByRole("link", { name: "Forgot password?" }).click();
  await expect(p2).toHaveURL(/\/forgot-password/);
  await expect(p2.getByRole("link", { name: "Step-by-step guide" })).toHaveAttribute("href", "https://workloop.seozial.com/docs/reset-password");

  await p2.waitForLoadState("load");
  // Fields by role and exact name: Next.js keeps the sign-in page in the document (hidden), and the
  // page's sections are labelled too ("Use a recovery code"), so plain label lookups match several things.
  await p2.getByRole("textbox", { name: "Email" }).fill(user.email);
  await p2.getByRole("textbox", { name: "Recovery code", exact: true }).fill("AAAAA-AAAAA");
  await p2.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
  await p2.getByLabel("Repeat new password").fill(NEW_PASSWORD);
  await p2.getByRole("button", { name: "Set new password" }).click();
  await expect(p2.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();

  await p2.getByRole("textbox", { name: "Recovery code", exact: true }).fill(code.toLowerCase());
  await p2.getByRole("button", { name: "Set new password" }).click();
  await expect(p2.getByText("Password changed")).toBeVisible();
  await expect(p2.getByText("You have 9 recovery codes left.", { exact: false })).toBeVisible();

  await expect(p2.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in");
  await p2.goto("/sign-in"); // a fresh page, without the hidden Forgot password form
  await clearSignInLimits();
  await fillSignInForm(p2, user.email, NEW_PASSWORD);
  await p2.getByRole("button", { name: "Sign in" }).click();
  await expect(p2).toHaveURL(/\/my-work/);
  await expect(p2.locator("h1").first()).toBeVisible();
  await ctx.close();
});
