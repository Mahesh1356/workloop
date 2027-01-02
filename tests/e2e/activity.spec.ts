import { test, expect, createUser, signIn, type E2EUser } from "./fixtures";

let someone: E2EUser;
test.beforeAll(async () => {
  someone = await createUser("member", "activity");
});

test("a slow action shows the saving line at the top until it's done", async ({ page }) => {
  await signIn(page, someone);
  await page.goto("/settings/notifications");
  const bar = page.getByTestId("activity-bar");
  await expect(bar).not.toHaveAttribute("data-active", "");

  // Hold the save for a moment, as a slow network would.
  let release: () => void = () => {};
  const held = new Promise<void>((r) => (release = r));
  await page.route("**/api/v1/notifications/prefs", async (route) => {
    if (route.request().method() === "GET") return route.continue();
    await held;
    await route.continue();
  });

  await page.getByRole("switch", { name: /play sounds/i }).click();
  await expect(bar).toHaveAttribute("data-active", "");
  release();
  await expect(bar).not.toHaveAttribute("data-active", "");
});
