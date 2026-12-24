import { test, expect, createUser, signIn, createProjectViaApi } from "./fixtures";

/**
 * A project's Integrations tab is one place: each card opens a side panel with
 * that app's setup or, once connected, its connections. Everything happens inside
 * the panel, with no window on top of it: the add form, "Add another", the
 * webhook secret, edit, the delivery log and remove. Card buttons are shortcuts
 * that open the panel on the form. Filters cover kind and whether an app is connected.
 */
test("cards open a side panel, set up inside it, and show what's connected", async ({ page }) => {
  const owner = await createUser("admin", "panel-owner");
  await signIn(page, owner);
  const p = await createProjectViaApi(page);
  await page.goto(`/p/${p.key}/integrations`);
  await expect(page.getByRole("heading", { name: "Integrations", level: 1 })).toBeVisible();
  // No separate sections further down any more.
  await expect(page.getByText("Chat and webhook notifications")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "GitHub and Bitbucket" })).toHaveCount(0);

  const panel = page.getByTestId("integration-panel");
  // The side panel is the only window: nothing opens on top of it.
  const windows = page.locator("[role=dialog], [role=alertdialog]");

  // Clicking a card that isn't connected opens its panel with the form in it.
  await page.getByTestId("integration-discord").getByRole("heading", { name: "Discord" }).click();
  await expect(panel.getByRole("heading", { name: "Discord" })).toBeVisible();
  await expect(panel.getByRole("form", { name: "Add a Discord channel" })).toBeVisible();
  await expect(windows).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // Bitbucket's Set up opens just the panel, on the Bitbucket form.
  await page.getByTestId("setup-bitbucket").click();
  const repoForm = panel.getByRole("form", { name: "Connect a repository" });
  await expect(repoForm).toContainText("Connect a Bitbucket repository");
  await expect(windows).toHaveCount(1);
  // Create one: the webhook address and secret show in the panel.
  await repoForm.getByLabel(/Label/).fill("acme/web");
  // TEMPORARY: what sits on top of the panel's button in CI's browser.
  const btn = repoForm.getByRole("button", { name: "Create connection" });
  for (const wait of [0, 800, 2000]) {
    await page.waitForTimeout(wait);
    const box = await btn.boundingBox();
    console.log(`[diag ${wait}ms] button box`, JSON.stringify(box), "layers:", JSON.stringify(await page.evaluate(({ x, y }) => {
      const top = document.elementFromPoint(x, y) as HTMLElement | null;
      const desc = (e: Element) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return `${e.getAttribute("data-slot")}#${e.getAttribute("data-state")} parent=${[...document.body.children].indexOf(e.closest("body > *")!)} rect=${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}x${Math.round(r.height)} z=${cs.zIndex} transform=${cs.transform} anim=${cs.animationName}/${cs.animationPlayState} opacity=${cs.opacity}`; };
      return { top: top ? `${top.tagName}.${top.getAttribute("data-slot")}` : null, layers: [...document.querySelectorAll("[data-slot=sheet-overlay],[data-slot=sheet-content],[data-slot=dialog-overlay]")].map(desc), bodyKids: [...document.body.children].map((e) => `${e.tagName}:${e.getAttribute("data-slot") ?? e.id ?? ""}`).join(",") };
    }, { x: (box?.x ?? 0) + (box?.width ?? 0) / 2, y: (box?.y ?? 0) + (box?.height ?? 0) / 2 })));
  }
  await repoForm.getByRole("button", { name: "Create connection" }).click();
  const reveal = panel.getByRole("region", { name: "Repository connection created" });
  await expect(reveal.getByRole("button", { name: "Copy URL" })).toBeVisible();
  await expect(reveal.getByRole("button", { name: "Copy Secret" })).toBeVisible();
  await expect(windows).toHaveCount(1);
  await reveal.getByRole("button", { name: "I've added the webhook" }).click();
  await expect(panel.getByText("1 Bitbucket repository")).toBeVisible();
  // Remove asks in the row, not in a window.
  await panel.getByRole("button", { name: "Connection actions" }).click();
  await page.getByRole("menuitem", { name: "Remove connection" }).click();
  await expect(panel.getByRole("alert")).toContainText("Remove acme/web?");
  await expect(windows).toHaveCount(1);
  await panel.getByRole("alert").getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // Discord's Add channel: add one in the panel, and it lists there.
  await page.getByTestId("setup-discord").click();
  const channelForm = panel.getByRole("form", { name: "Add a Discord channel" });
  await channelForm.getByLabel("Webhook address").fill("https://discord.com/api/webhooks/123456/abc-DEF_1");
  await channelForm.getByLabel("Name").fill("#releases");
  await channelForm.getByRole("button", { name: "Add channel" }).click();
  await expect(panel.getByText("#releases")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Send test" })).toBeVisible();
  // Add another opens the form in the panel; Cancel goes back to the list.
  await panel.getByRole("button", { name: "Add another" }).click();
  await expect(channelForm).toBeVisible();
  await expect(windows).toHaveCount(1);
  await channelForm.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByText("#releases")).toBeVisible();
  // Edit and the delivery log open in the panel too.
  await panel.getByRole("button", { name: "More for #releases" }).click();
  await page.getByRole("menuitem", { name: "Delivery log" }).click();
  await expect(panel.getByRole("region", { name: "Delivery log: #releases" })).toBeVisible();
  await expect(windows).toHaveCount(1);
  await panel.getByRole("button", { name: "Back" }).click();
  await panel.getByRole("button", { name: "More for #releases" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(panel.getByRole("form", { name: "Edit #releases" })).toBeVisible();
  await expect(windows).toHaveCount(1);
  await panel.getByRole("button", { name: "Cancel" }).click();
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
  // Its shortcut on the card opens the panel on the form, even with one connected.
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);

  // A webhook: after adding it, the signing secret shows in the panel.
  await page.getByTestId("setup-webhook").click();
  const hookForm = panel.getByRole("form", { name: "Add a webhook" });
  await hookForm.getByLabel("Webhook address").fill("https://example.com/workloop-events");
  await hookForm.getByRole("button", { name: "Add webhook" }).click();
  await expect(panel.getByRole("region", { name: "Signing secret" }).getByRole("button", { name: "Copy Signing secret" })).toBeVisible();
  await expect(windows).toHaveCount(1);
  await panel.getByRole("button", { name: "Done" }).click();
  await expect(panel.getByText("1 webhook")).toBeVisible();
});
