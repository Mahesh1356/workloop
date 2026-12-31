import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";
import { admin } from "../helpers/users";

let owner: E2EUser;
test.beforeAll(async () => {
  owner = await createUser("member", "formowner");
});

test("forms: build, share publicly, fill without signing in, ticket with Form badge, create ticket by hand", async ({ page, browser }) => {
  test.setTimeout(150_000);
  await signIn(page, owner);
  const project = await createProjectViaApi(page, { method: "kanban" });

  // Build a form from the sidebar's Forms page.
  await page.goto("/forms");
  await page.getByRole("button", { name: "New form" }).first().click();
  await expect(page).toHaveURL(/\/forms\/[0-9a-f-]{36}/);
  const formId = page.url().split("/forms/")[1]!.split("?")[0]!;
  await page.getByLabel("Form title").fill("Bug report ");
  await page.getByLabel("Question 1", { exact: true }).fill("What's wrong?");
  await page.getByRole("button", { name: "Add question" }).click();
  await page.getByRole("menuitem", { name: "Dropdown" }).click();
  await page.getByLabel("Question 2", { exact: true }).fill("How urgent?");
  await page.getByRole("textbox", { name: "Option 1", exact: true }).fill("Low");
  await page.getByRole("button", { name: "Add option" }).click();
  await page.getByRole("textbox", { name: "Option 2", exact: true }).fill("Urgent ");
  await expect(page.getByTestId("save-state")).toHaveText("All changes saved · not published yet", { timeout: 10_000 });
  await expect(page.getByTestId("form-state")).toHaveText("Draft");
  // Questions can be dragged into a new order.
  // Give the drag a moment to measure the cards after each key, as a person would.
  await page.getByRole("button", { name: "Drag to move question 2" }).focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(250);
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(250);
  await page.keyboard.press("Space");
  await expect(page.getByLabel("Question 1", { exact: true })).toHaveValue("How urgent?");
  await page.getByRole("button", { name: "Move down" }).first().click();
  await expect(page.getByLabel("Question 1", { exact: true })).toHaveValue("What's wrong?");
  await expect(page.getByTestId("save-state")).toHaveText("All changes saved · not published yet", { timeout: 10_000 });
  await page.getByRole("button", { name: "Publish", exact: true }).click();
  await expect(page.getByTestId("form-state")).toHaveCount(0);
  await expect(page.getByTestId("save-state")).toHaveText("All changes saved");

  // Once live, edits are saved but wait for Publish changes.
  await page.getByLabel("Form title").fill("Bug report (new)");
  await expect(page.getByTestId("save-state")).toHaveText("All changes saved · not live until you publish", { timeout: 10_000 });
  await expect(page.getByTestId("form-state")).toHaveText("Unpublished changes");
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Discard changes" }).click();
  await expect(page.getByLabel("Form title")).toHaveValue("Bug report");
  await expect(page.getByTestId("form-state")).toHaveCount(0);

  // Public link.
  await page.getByRole("tab", { name: "Sharing" }).click();
  await page.getByRole("radio", { name: /Anyone with the link/ }).click();
  await expect(page.getByText("Anyone with the link can fill this form")).toBeVisible();
  const link = await page.getByLabel("Form link").inputValue();

  // Tickets for every response, in the project.
  await page.getByRole("tab", { name: "Tickets" }).click();
  await page.getByRole("checkbox", { name: "Create a ticket for every response" }).click();
  await page.getByLabel("Ticket project").click();
  await page.getByRole("option", { name: project.name }).click();
  await page.getByLabel("Title comes from").click();
  await page.getByRole("option", { name: "What's wrong?" }).click();
  await page.getByLabel("Priority comes from").click();
  await page.getByRole("option", { name: "How urgent?" }).click();
  await page.getByRole("button", { name: "Save ticket settings" }).click();
  await expect(page.getByText(/Every new response becomes a ticket/)).toBeVisible();

  // A visitor with no account fills it.
  const visitor = await browser.newContext();
  const vp = await visitor.newPage();
  await vp.goto(link);
  await expect(vp.getByRole("heading", { name: "Bug report" })).toBeVisible();
  await vp.getByRole("button", { name: "Send" }).click();
  await expect(vp.getByText("This question is required")).toBeVisible();
  await vp.getByLabel(/What's wrong/).fill("Checkout button missing");
  await vp.getByLabel(/How urgent/).click();
  await vp.getByRole("option", { name: "Urgent" }).click();
  await vp.getByRole("button", { name: "Send" }).click();
  await expect(vp.getByTestId("form-thank-you")).toBeVisible();
  await visitor.close();

  await createItemViaApi(page, project.key, { title: "Ticket filed without a form" });

  // The ticket shows the Form badge and where it came from.
  await page.goto(`/p/${project.key}/list`);
  const row = page.getByRole("row").filter({ hasText: "Checkout button missing" });
  const manualRow = page.getByRole("row").filter({ hasText: "Ticket filed without a form" });
  await expect(row).toBeVisible();
  await expect(manualRow).toBeVisible();
  await expect(row.getByTestId("form-badge")).toBeVisible();
  await row.getByText("Checkout button missing", { exact: true }).click();
  const sheet = page.getByRole("dialog");
  const block = sheet.getByTestId("from-form");
  await expect(block).toContainText("Bug report");
  await expect(block).toContainText("Public visitor");
  await expect(block).toContainText("Web form");
  await expect(page.getByText("Urgent").first()).toBeVisible();

  // Form filter.
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await page.getByRole("button", { name: /Filter/ }).click();
  await page.getByRole("menuitem", { name: "Form", exact: true }).press("ArrowRight");
  const notFromForm = page.getByRole("menuitemcheckbox", { name: "Not from a form", exact: true });
  await notFromForm.press("Space");
  await expect(notFromForm).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("Escape");
  await expect(row).toHaveCount(0);
  await expect(manualRow).toBeVisible();

  // Turn the ticket checkbox off, send another one, and make its ticket by hand.
  const form = await api(page).get<{ form: { version: number; slug: string } }>(`/forms/${formId}`);
  await api(page).patch(`/forms/${formId}`, { version: form.form.version, ticket_enabled: false });
  await page.goto(link);
  await page.getByLabel(/What's wrong/).fill("Search is slow");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByTestId("form-thank-you")).toBeVisible();

  await page.goto(`/forms/${formId}?tab=responses`);
  await expect(page.getByTestId("response-row")).toHaveCount(2);
  await page.getByTestId("create-ticket").first().click();
  await page.getByTestId("confirm-create-ticket").click();
  await expect(page.getByText(/Ticket .* created/)).toBeVisible();
  await expect(page.getByTestId("create-ticket")).toHaveCount(0);

  // Summary.
  await page.getByRole("radio", { name: "Summary" }).click();
  await expect(page.getByTestId("form-summary")).toContainText("Became tickets");
});

test("forms: send to a Slack channel from the Sharing tab", async ({ page }) => {
  test.setTimeout(90_000);
  const { createServer } = await import("node:http");
  const { admin } = await import("../helpers/users");
  const posted: string[] = [];
  const slack = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const path = req.url ?? "";
      if (path.endsWith("/chat.postMessage")) posted.push(body);
      const answer = path.endsWith("/auth.test")
        ? { ok: true, team_id: "T123", team: "Acme" }
        : path.endsWith("/conversations.list")
          ? { ok: true, channels: [{ id: "C_SUPPORT", name: "support", is_private: false }, { id: "C_DESIGN", name: "design", is_private: false }] }
          : path.endsWith("/chat.postMessage")
            ? { ok: true, channel: "C_SUPPORT", ts: "1.1" }
            : { ok: true };
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((ok) => slack.listen(4555, "127.0.0.1", () => ok()));
  const boss = await createUser("owner", "formslack");
  try {
    await admin.from("chat_apps").delete().eq("provider", "slack");
    await signIn(page, boss);
    const saved = await api(page).patch("/admin/chat-apps/slack", { version: 0, signing_secret: "slack-signing-secret-for-tests", bot_token: "xoxb-e2e" });
    await api(page).patch("/admin/chat-apps/slack", { version: saved.app.version, enabled: true });
    const form = await api(page).post("/forms", { title: "Support request" });
    const formId = form.form.id;
    // New forms start as drafts; Send to Slack works once the form is published.
    await api(page).post(`/forms/${formId}/publish`, { version: form.form.version });

    await page.goto(`/forms/${formId}?tab=sharing`);
    await page.getByRole("tab", { name: "Sharing" }).click();
    await page.getByRole("button", { name: "Send to Slack" }).click();
    const dialog = page.getByTestId("send-to-chat");
    // The channel is a dropdown with a search box; its list opens above the dialog.
    await dialog.getByRole("combobox", { name: "Channel" }).click();
    const targets = page.getByTestId("send-targets");
    await expect(targets.getByRole("option", { name: "support" })).toBeVisible();
    await targets.getByPlaceholder("Search channels").fill("supp");
    await expect(targets.getByRole("option", { name: "design" })).toHaveCount(0);
    await targets.getByRole("option", { name: /support/ }).click();
    await expect(dialog.getByRole("combobox", { name: "Channel" })).toContainText("support");
    await dialog.getByLabel("Message (optional)").fill("Need help? Fill this in.");
    await dialog.getByRole("button", { name: "Send to #support" }).click();
    await expect(page.getByText('Sent "Support request" to support')).toBeVisible();
    expect(posted).toHaveLength(1);
    expect(new URLSearchParams(posted[0]).get("blocks")).toContain("workloop_fill_form");
  } finally {
    await admin.from("chat_apps").delete().eq("provider", "slack");
    await new Promise<void>((ok) => slack.close(() => ok()));
  }
});

for (const phone of [false, true]) {
  test(`forms: the sidebar's response count and star never overlap (${phone ? "phone" : "desktop"})`, async ({ newContext }) => {
    const ctx = await newContext(phone ? { viewport: { width: 375, height: 812 }, hasTouch: true } : {});
    const page = await ctx.newPage();
    const user = await createUser("member", "formstar");
    await signIn(page, user);
    const ids: string[] = [];
    for (const title of ["Starred form with quite a long title", "Plain form with quite a long title"]) {
      const { form } = await api(page).post<{ form: { id: string } }>("/forms", { title });
      const { error } = await admin.from("forms").update({ response_count: 1234 }).eq("id", form.id);
      if (error) throw error;
      ids.push(form.id);
    }
    await api(page).put("/me/shortcuts", { kind: "form", id: ids[0], starred: true });

    await page.goto("/forms");
    if (phone) await page.getByRole("button", { name: "Toggle Sidebar" }).click();
    for (const [i, id] of ids.entries()) {
      const row = page.locator('[data-sidebar="menu-item"]').filter({ has: page.locator(`a[href="/forms/${id}"]`) });
      const count = row.locator('[data-sidebar="menu-badge"]');
      const star = row.getByRole("button", { name: i === 0 ? /^Unstar / : /^Star / });
      await expect(count).toHaveText("1234");
      if (!phone) await row.hover();
      await expect(star).toHaveCSS("opacity", "1");
      await expect(count).toBeVisible();
      await expect(count).toHaveCSS("opacity", "1");
      // Left to right: title, count, star.
      await expect(async () => {
        const [t, c, s] = await Promise.all([row.locator("a > span").boundingBox(), count.boundingBox(), star.boundingBox()]);
        expect(t!.x + t!.width).toBeLessThanOrEqual(c!.x);
        expect(c!.x + c!.width).toBeLessThanOrEqual(s!.x);
      }).toPass();
    }
  });
}
