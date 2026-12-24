import { test, expect, createUser, signIn, createProjectViaApi } from "./fixtures";

/**
 * A project's Integrations tab is one place: each card opens a side panel with
 * that app's setup or, once connected, its connections. Card buttons are
 * shortcuts that open the "add" window straight away. Filters cover kind and
 * whether an app is connected.
 */
test("cards open a side panel, set up there, and show what's connected", async ({ page }) => {
  const owner = await createUser("admin", "panel-owner");
  await signIn(page, owner);
  const p = await createProjectViaApi(page);
  await page.goto(`/p/${p.key}/integrations`);
  await expect(page.getByRole("heading", { name: "Integrations", level: 1 })).toBeVisible();
  // No separate sections further down any more.
  await expect(page.getByText("Chat and webhook notifications")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "GitHub and Bitbucket" })).toHaveCount(0);

  const panel = page.getByTestId("integration-panel");
  const dialog = page.getByRole("dialog", { name: /Add a notification channel|Connect a repository/ });

  // Clicking a card that isn't connected opens its panel with the setup.
  await page.getByTestId("integration-discord").getByRole("heading", { name: "Discord" }).click();
  await expect(panel.getByRole("heading", { name: "Discord" })).toBeVisible();
  await expect(panel.getByText("No Discord channels yet")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // Bitbucket's Set up opens the panel and "Connect a repository" with Bitbucket picked.
  page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") console.log("page", m.type(), m.text().slice(0, 300)); });
  page.on("pageerror", (e) => console.log("pageerror", e.message.slice(0, 300)));
  const windows = () => page.evaluate(() => [...document.querySelectorAll("[role=dialog]")].map((d) => `${d.getAttribute("data-state")}:${d.getAttribute("aria-labelledby") ? document.getElementById(d.getAttribute("aria-labelledby")!)?.textContent : "?"}`).join(" | ") + ` body-pe=${getComputedStyle(document.body).pointerEvents}`);
  await page.evaluate(() => {
    (window as unknown as { clicks: string[] }).clicks = [];
    for (const t of ["pointerdown", "mousedown", "pointerup", "click"]) {
      document.addEventListener(t, (e) => (window as unknown as { clicks: string[] }).clicks.push(`${t}:${(e.target as HTMLElement)?.tagName}:${(e.target as HTMLElement)?.getAttribute?.("data-testid") ?? ""}:${(e.target as HTMLElement)?.textContent?.slice(0, 20)}`), true);
    }
  });
  console.log("setup buttons:", await page.locator("[data-testid=setup-bitbucket]").evaluateAll((els) => els.map((e) => e.outerHTML.slice(0, 200))));
  await page.getByTestId("setup-bitbucket").click();
  console.log("events:", await page.evaluate(() => (window as unknown as { clicks: string[] }).clicks.join(" ; ")));
  // Logged for CI, where this step has behaved differently: every open window and its state.
  console.log("windows at 0ms:", await windows());
  await page.waitForTimeout(400);
  console.log("windows at 400ms:", await windows());
  await page.waitForTimeout(1000);
  console.log("windows at 1400ms:", await windows());
  await expect(dialog.getByRole("radio", { name: /Bitbucket/ })).toHaveAttribute("aria-checked", "true");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.getByText("No Bitbucket repositories connected")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // Discord's Add channel: add one, and it lists in the panel.
  await page.getByTestId("setup-discord").click();
  await expect(dialog.getByRole("radio", { name: /Discord/ })).toHaveAttribute("aria-checked", "true");
  await dialog.getByLabel("Webhook address").fill("https://discord.com/api/webhooks/123456/abc-DEF_1");
  await dialog.getByLabel("Name").fill("#releases");
  await dialog.getByRole("button", { name: "Add channel" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(panel.getByText("#releases")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Add another" })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Send test" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // The card says Connected, with a count.
  const discord = page.getByTestId("integration-discord");
  await expect(discord).toContainText("Connected");
  await expect(page.getByTestId("integration-discord-summary")).toHaveText(/1 channel/);

  // Filters: Connected shows Discord and hides Slack; Not connected the other way round.
  await page.getByRole("tab", { name: /^Connected/ }).click();
  await expect(discord).toBeVisible();
  await expect(page.getByTestId("integration-slack")).toHaveCount(0);
  await page.getByRole("tab", { name: /^Not connected/ }).click();
  await expect(discord).toHaveCount(0);
  await expect(page.getByTestId("integration-slack")).toBeVisible();
  await page.getByRole("tab", { name: /^Not connected/ }).click();
  await expect(discord).toBeVisible();

  // A connected card opens its details: the channel, with its actions.
  await discord.getByRole("heading", { name: "Discord" }).click();
  await expect(panel.getByText("1 Discord channel")).toBeVisible();
  await expect(panel.getByText("#releases")).toBeVisible();

  // Webhooks open the same window with Webhook picked.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await page.getByTestId("setup-webhook").click();
  await expect(dialog.getByRole("radio", { name: /Webhook/ })).toHaveAttribute("aria-checked", "true");
});
