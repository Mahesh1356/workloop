import { test, expect, createUser, signIn, createProjectViaApi } from "./fixtures";

/**
 * On a project's Integrations tab, each card's button opens that app's own
 * setup window right there (no scrolling down to another section), and once it
 * is set up the app shows in the list below and the card says Connected.
 */
test("Set up and Add channel open their own window, and the result lists below", async ({ page }) => {
  const owner = await createUser("admin", "popup-owner");
  await signIn(page, owner);
  const p = await createProjectViaApi(page);
  await page.goto(`/p/${p.key}/integrations`);
  await expect(page.getByRole("heading", { name: "Integrations", level: 1 })).toBeVisible();
  const dialog = page.getByRole("dialog");

  // Bitbucket's Set up opens "Connect a repository" with Bitbucket picked. The page stays
  // where it is: the card doesn't move, so nothing scrolled down to another section.
  const card = page.getByTestId("integration-bitbucket");
  await card.scrollIntoViewIfNeeded();
  const before = (await card.boundingBox())!.y;
  await page.getByTestId("setup-bitbucket").click();
  await expect(dialog.getByText("Connect a repository")).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /Bitbucket/ })).toHaveAttribute("aria-checked", "true");
  expect((await card.boundingBox())!.y).toBe(before);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);

  // GitHub's opens the same window with GitHub picked.
  await page.getByTestId("setup-github").click();
  await expect(dialog.getByRole("radio", { name: /GitHub/ })).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  // Discord's Add channel opens the channel window with Discord picked and its steps.
  const discord = page.getByTestId("integration-discord");
  await discord.scrollIntoViewIfNeeded();
  const at = (await discord.boundingBox())!.y;
  await page.getByTestId("setup-discord").click();
  await expect(dialog.getByText("Add a notification channel")).toBeVisible();
  await expect(dialog.getByRole("radio", { name: /Discord/ })).toHaveAttribute("aria-checked", "true");
  expect((await discord.boundingBox())!.y).toBe(at);
  await dialog.getByLabel("Webhook address").fill("https://discord.com/api/webhooks/123456/abc-DEF_1");
  await dialog.getByLabel("Name").fill("#releases");
  await dialog.getByRole("button", { name: "Add channel" }).click();
  await expect(dialog).toHaveCount(0);

  // It shows in the list below, and the Discord card now says Connected.
  await expect(page.locator("#notifications").getByText("#releases")).toBeVisible();
  await expect(page.getByTestId("integration-discord")).toContainText("Connected");

  // Webhooks open the same window with Webhook picked.
  await page.getByTestId("setup-webhook").click();
  await expect(dialog.getByRole("radio", { name: /Webhook/ })).toHaveAttribute("aria-checked", "true");
});
