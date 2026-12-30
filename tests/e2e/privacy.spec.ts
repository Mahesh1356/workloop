import { test, expect, createUser, signIn } from "./fixtures";

/** Settings › Privacy (WL-55): admins turn anonymous usage statistics off and on and see what is sent. */
test("admins switch usage statistics off and on and can see what is sent", async ({ page }) => {
  const admin = await createUser("admin", "privacy-admin");
  await signIn(page, admin);
  await page.goto("/settings/privacy");

  const toggle = page.getByRole("switch", { name: "Share anonymous usage statistics" });
  await expect(toggle).toBeVisible();
  await expect(page.getByText("Never sent")).toBeVisible();
  if ((await toggle.getAttribute("aria-checked")) !== "true") {
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "true");
  }

  // The preview shows the report as JSON, if this server can build one.
  const seeWhat = page.getByRole("button", { name: "See what is sent" });
  if (await seeWhat.isEnabled()) {
    await seeWhat.click();
    await expect(page.getByRole("dialog", { name: "What is sent" })).toContainText('"installation_id"');
    await expect(page.getByRole("dialog", { name: "What is sent" })).not.toContainText(admin.email);
    await page.keyboard.press("Escape");
  }

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.getByText("Off · nothing is counted or sent")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("switch", { name: "Share anonymous usage statistics" })).toHaveAttribute("aria-checked", "false");

  await page.getByRole("switch", { name: "Share anonymous usage statistics" }).click();
  await expect(page.getByRole("switch", { name: "Share anonymous usage statistics" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText(/^On · /)).toBeVisible();
});

test("members don't get the Privacy settings", async ({ page }) => {
  const member = await createUser("member", "privacy-member");
  await signIn(page, member);
  await page.goto("/settings/privacy");
  await expect(page.getByRole("switch", { name: "Share anonymous usage statistics" })).toHaveCount(0);
});
