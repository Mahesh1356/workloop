import { test, expect, createUser, signIn } from "./fixtures";

/** Settings › Chat apps shows each app as a card; its setup and secrets are in a side panel. */
test("chat apps are cards that open a side panel with the setup", async ({ page }) => {
  const admin = await createUser("admin", "chat-cards-admin");
  await signIn(page, admin);
  await page.goto("/settings/chat-apps");
  for (const id of ["slack", "teams", "intercom"]) await expect(page.getByTestId(`chat-app-${id}`)).toBeVisible();
  // Secrets and steps aren't on the page itself any more.
  await expect(page.getByLabel(/Signing secret/)).toHaveCount(0);

  await page.getByTestId("chat-app-slack").getByRole("heading", { name: "Slack app" }).click();
  const slack = page.getByTestId("chat-app-panel-slack");
  await expect(slack.getByRole("button", { name: "Copy manifest" })).toBeVisible();
  await expect(slack.getByLabel(/Signing secret/)).toBeVisible();
  await expect(slack.getByRole("switch", { name: "Slack app on or off" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(slack).toHaveCount(0);

  // The card's own button opens the same panel.
  await page.getByTestId("chat-app-teams").getByRole("button", { name: /Set up|Details/ }).click();
  const teams = page.getByTestId("chat-app-panel-teams");
  await expect(teams.getByText("Messaging endpoint", { exact: true }).first()).toBeVisible();
  await expect(teams.getByLabel("Microsoft App ID")).toBeVisible();
});
