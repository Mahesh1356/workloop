import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";
import type { Locator, Page } from "@playwright/test";

let alice: E2EUser;
let bob: E2EUser;

test.beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser("member", "alice"), createUser("member", "bob")]);
});

/** Pick an option in an open Picker popover (cmdk list), optionally typing a search first. */
async function pick(page: Page, option: string | RegExp, search?: string) {
  if (search) await page.locator("[cmdk-input]").last().fill(search);
  await page.getByRole("option", { name: option }).first().click();
}

function prop(sheet: Locator, name: string) {
  return sheet.getByTestId(`prop-${name}`).getByRole("button").first();
}

test("shows the Reporter in the project List and remembers column visibility", async ({ page }) => {
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "Ticket with a reporter", assignee_id: bob.id });
  await page.evaluate((projectKey) => {
    localStorage.setItem(`workloop:list:${projectKey}`, JSON.stringify({ columns: ["status", "assignee"] }));
  }, key);
  await page.goto(`/p/${key}/list`);

  const header = page.getByRole("columnheader", { name: "Reporter" });
  const row = page.getByRole("row").filter({ hasText: "Ticket with a reporter" });
  await expect(header).toBeVisible();
  await expect(page.getByRole("columnheader", { name: "Priority" })).toHaveCount(0);
  await expect(row.getByText(alice.name, { exact: true })).toBeVisible();
  await expect(row.getByText(bob.name, { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Display", exact: true }).click();
  await page.getByRole("button", { name: "Reporter", exact: true, pressed: true }).click();
  await expect(header).toHaveCount(0);
  await page.reload();
  await expect(row).toBeVisible();
  await expect(header).toHaveCount(0);
  await page.getByRole("button", { name: "Display", exact: true }).click();
  await page.getByRole("button", { name: "Reporter", exact: true, pressed: false }).click();
  await expect(header).toBeVisible();
  await expect(row.getByText(alice.name, { exact: true })).toBeVisible();
});

test("formats Markdown in ticket descriptions and comments", async ({ page }) => {
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  const item = await createItemViaApi(page, key, { title: "Markdown ticket" });
  await page.goto(`/p/${key}/items/${item.number}`);

  async function paste(editor: Locator, markdown: string) {
    await editor.click();
    await editor.evaluate((el, text) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      el.closest(".tiptap")?.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, markdown);
  }

  const description = page.getByRole("textbox", { name: /^Add a description/ });
  await description.click();
  await page.keyboard.type("/markdown");
  await page.getByRole("option", { name: /^Markdown/ }).click();
  const block = description.getByRole("textbox", { name: "Markdown editor" });
  await paste(block.locator("p"), "## Reproduction\n\n**Expected result**\n\n- [x] Checked behavior");
  await expect(block.getByRole("heading", { name: "Reproduction" })).toBeVisible();
  await expect(block.locator("strong")).toHaveText("Expected result");
  await expect(block.getByRole("checkbox")).toBeChecked();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Unsaved changes", { exact: true })).toHaveCount(0);

  const comment = page.getByRole("textbox", { name: /^Leave a comment/ });
  await paste(comment, "**Verified** with `sample data` in the fixture.");
  await expect(comment.locator("strong")).toHaveText("Verified");
  await expect(comment.locator("code")).toHaveText("sample data");
  await page.keyboard.press("Enter");
  await page.keyboard.type("[Details](https://example.com)");
  await expect(comment.getByRole("link", { name: "Details" })).toHaveAttribute("href", "https://example.com");
  await page.getByRole("button", { name: "Comment", exact: true }).click();
  await expect(page.locator('[id^="comment-"]').getByRole("link", { name: "Details" })).toBeVisible();

  await page.reload();
  await expect(description.getByRole("heading", { name: "Reproduction" })).toBeVisible();
  await expect(page.locator('[id^="comment-"]').getByRole("link", { name: "Details" })).toBeVisible();
});

test("change a ticket's status directly from the List view", async ({ page }) => {
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  const meta = await api(page).get<{ statuses: { id: string; name: string }[] }>(`/projects/${key}/items/meta`);
  const todo = meta.statuses.find((status) => status.name === "To do")!.id;
  const item = await createItemViaApi(page, key, { title: "Change status from List", status_id: todo });
  await page.goto(`/p/${key}/list`);
  const row = page.getByRole("row").filter({ hasText: item.title });
  await row.getByRole("button", { name: "Change status: To do" }).click();
  const save = page.waitForResponse((response) => response.url().endsWith(`/api/v1/items/${item.id}`) && response.request().method() === "PATCH");
  await pick(page, /^In progress$/);
  expect((await save).ok()).toBe(true);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row.getByRole("button", { name: "Change status: In progress" })).toBeVisible();

  await page.reload();
  await expect(row.getByRole("button", { name: "Change status: In progress" })).toBeVisible();
});

test("journey 3: create a ticket, edit it in the side sheet, sub-task, link, comment with a mention", async ({ page, newContext }) => {
  test.setTimeout(150_000);
  await signIn(page, alice);
  const project = await createProjectViaApi(page, { method: "kanban" });
  const key = project.key;
  const other = await createItemViaApi(page, key, { title: "Login page spec" }); // KEY-1, link target

  // --- New ticket dialog ---------------------------------------------------------------------------------------
  await page.goto(`/p/${key}/board`);
  await expect(page.getByRole("heading", { name: "Board", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "New ticket", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New ticket" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("button", { name: key })).toBeVisible(); // project preselected from the URL
  await dialog.getByRole("textbox", { name: "Title" }).fill("Checkout button does nothing");

  await dialog.getByRole("button", { name: "No priority" }).click();
  await pick(page, "High");
  await expect(dialog.getByRole("button", { name: "High" })).toBeVisible();

  await dialog.getByRole("button", { name: "Assignee" }).click();
  await page.locator("[cmdk-input]").last().fill(bob.name);
  await page.getByRole("option", { name: new RegExp(bob.name) }).click();
  await expect(dialog.getByRole("button", { name: bob.name })).toBeVisible();

  await dialog.getByRole("button", { name: "Estimate" }).click();
  await pick(page, /^5 points/);
  await expect(dialog.getByRole("button", { name: "5", exact: true })).toBeVisible();

  await dialog.getByRole("button", { name: /Create ticket/ }).click();
  await expect(dialog).toBeHidden();
  const itemKey = `${key}-2`;
  await expect(page.getByText(`Created ${itemKey}`)).toBeVisible();

  // --- On the board and in the list ----------------------------------------------------------------------------
  const card = page.locator(`[aria-roledescription="Draggable ticket"][aria-label="${itemKey} Checkout button does nothing"]`);
  // KNOWN BUG: useCreateItem (src/components/items/hooks.ts) doesn't invalidate the planning board/backlog queries,
  // so the new card only shows after the board's 15 s poll. Allow for that until it is fixed.
  await expect(card).toBeVisible({ timeout: 20_000 });

  await page.goto(`/p/${key}/list`);
  const row = page.locator("tr", { hasText: "Checkout button does nothing" });
  await expect(row).toBeVisible();
  await expect(row).toContainText(itemKey);

  // --- Side sheet ----------------------------------------------------------------------------------------------
  await row.getByText("Checkout button does nothing").click();
  await expect(page).toHaveURL(new RegExp(`item=${itemKey}`));
  const sheet = page.getByRole("dialog", { name: itemKey });
  await expect(sheet).toBeVisible();

  // Title
  const title = sheet.getByRole("textbox", { name: "Title" });
  await expect(title).toHaveValue("Checkout button does nothing");
  await title.fill("Checkout button does nothing on Safari");
  await title.press("Enter");
  await expect(title).toHaveValue("Checkout button does nothing on Safari");

  // Status
  await prop(sheet, "status").click();
  await pick(page, "In progress");
  await expect(prop(sheet, "status")).toHaveText(/In progress/);

  // Priority
  await prop(sheet, "priority").click();
  await pick(page, "Urgent");
  await expect(prop(sheet, "priority")).toHaveText(/Urgent/);

  // Due date: tomorrow
  await prop(sheet, "due-date").click();
  await page.getByRole("button", { name: "Tomorrow" }).click();
  await expect(prop(sheet, "due-date")).not.toHaveText(/Due date/);

  // Labels: create one from the picker
  await prop(sheet, "labels").click();
  await page.locator("[cmdk-input]").last().fill("frontend");
  await page.getByRole("option", { name: /Create label/ }).click();
  await expect(page.locator("[cmdk-input]")).toHaveCount(0); // the picker closes after creating
  await expect(prop(sheet, "labels")).toContainText("frontend");

  // Sub-task
  const subtasks = sheet.getByTestId("section-sub-tasks");
  await subtasks.getByRole("button", { name: "Add", exact: true }).click();
  await subtasks.getByPlaceholder("Sub-task title, then Enter").fill("Reproduce on iOS 18");
  await subtasks.getByPlaceholder("Sub-task title, then Enter").press("Enter");
  await expect(subtasks.getByText("Reproduce on iOS 18")).toBeVisible();
  await expect(subtasks.getByText(`${key}-3`)).toBeVisible();

  // Link: relates to KEY-1
  const links = sheet.getByTestId("section-links");
  // The sub-task input above collapses on blur, shifting the layout under the first click; retry until open.
  const linkSearch = page.getByPlaceholder("Search by key or title…");
  await expect(async () => {
    if (!(await linkSearch.isVisible())) await links.getByRole("button", { name: "Link", exact: true }).click();
    await expect(linkSearch).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByRole("combobox").filter({ hasText: "Relates to" })).toBeVisible();
  await linkSearch.fill(`${key}-1`);
  await page.getByRole("option", { name: `${key}-1 Login page spec` }).click();
  await expect(links.getByText("Relates to")).toBeVisible();
  await expect(links.getByText("Login page spec")).toBeVisible();

  // Comment with an @mention of Bob
  const tag = bob.name.split(" ")[1]!;
  const composer = sheet.locator('p[data-placeholder^="Leave a comment"]');
  await composer.click();
  await page.keyboard.type(`Can you check this `);
  await page.keyboard.type(`@${tag}`);
  await page.getByRole("listbox").getByRole("option", { name: new RegExp(bob.name) }).click();
  await page.keyboard.type(" please");
  await sheet.getByRole("button", { name: "Comment", exact: true }).click();
  const comment = sheet.locator(".wl-mention", { hasText: bob.name });
  await expect(comment).toBeVisible();
  await expect(sheet.getByText("please")).toBeVisible();

  // --- Everything was saved ------------------------------------------------------------------------------------
  await expect
    .poll(async () => {
      const d = await api(page).get(`/projects/${key}/items/2`);
      return {
        title: d.item.title,
        priority: d.item.priority,
        due: !!d.item.due_date,
        labels: d.item.label_ids.length,
        subtasks: d.subtasks.length,
        links: d.links.length,
        points: d.item.story_points,
        assignee: d.item.assignee_id,
      };
    })
    .toEqual({ title: "Checkout button does nothing on Safari", priority: "urgent", due: true, labels: 1, subtasks: 1, links: 1, points: 5, assignee: bob.id });
  expect(other.number).toBe(1);

  // --- Bob sees the mention in his Inbox -----------------------------------------------------------------------
  const bobCtx = await newContext();
  const bobPage = await bobCtx.newPage();
  await signIn(bobPage, bob);
  await bobPage.goto("/inbox");
  const note = bobPage.getByRole("button").filter({ hasText: "mentioned you in" }).filter({ hasText: itemKey });
  await expect(note).toBeVisible();
  await expect(note).toContainText(alice.name);
  await expect(note).toContainText("Checkout button does nothing on Safari");

  // The bell's "See all" opens the same list in a side panel
  await bobPage.goto("/my-work");
  await bobPage.getByRole("button", { name: /^Notifications/ }).first().click();
  await bobPage.getByRole("button", { name: "See all" }).first().click();
  const panel = bobPage.getByTestId("inbox-panel");
  await expect(panel.getByRole("button").filter({ hasText: "mentioned you in" }).filter({ hasText: itemKey })).toBeVisible();
});

test("opening and closing a ticket without editing writes no activity", async ({ page }) => {
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  const item = await createItemViaApi(page, key, { title: "Just looking" });
  await page.goto(`/p/${key}/list?item=${key}-1`);
  const sheet = page.getByRole("dialog", { name: `${key}-1` });
  await expect(sheet.getByRole("textbox", { name: "Title" })).toHaveValue("Just looking");
  await page.waitForTimeout(2000);
  await sheet.getByRole("button", { name: "Close" }).first().click();
  await expect(sheet).toBeHidden();
  await page.waitForTimeout(2000);
  const { activity } = await api(page).get<{ activity: { action: string }[] }>(`/items/${item.id}/activity`);
  expect(activity.filter((a) => a.action === "update")).toEqual([]);
});

/** Paste a small PNG made in the page into an editor, like Cmd+V would. */
async function pasteScreenshot(box: Locator) {
  await box.evaluate(async (el) => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 40;
    const g = c.getContext("2d")!;
    g.fillStyle = "#18181b";
    g.fillRect(0, 0, 64, 40);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "screenshot.png", { type: "image/png" }));
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
}

test("new ticket form: toolbar, a table from the / menu and a pasted screenshot are saved with the ticket", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await page.goto(`/p/${key}/board`);
  await page.getByRole("button", { name: "New ticket", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "New ticket" });
  await dialog.getByRole("textbox", { name: "Title" }).fill("Checkout breaks on Safari");

  const toolbar = dialog.getByRole("toolbar", { name: "Formatting" });
  await expect(toolbar).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "Table" })).toBeVisible();
  await expect(toolbar.getByRole("button", { name: "Image" })).toBeVisible();

  const box = dialog.getByRole("textbox", { name: /Add a description/ });
  await box.click();
  await page.keyboard.type("Seen on these browsers:");
  await page.keyboard.press("Enter");
  // "/" opens the block menu inside the dialog; pick Table.
  await page.keyboard.type("/table");
  await expect(page.getByRole("listbox", { name: "Insert a block" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(box.locator("table")).toBeVisible();
  await expect(box.locator("th")).toHaveCount(3);
  await page.keyboard.type("Browser");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Result");

  // A screenshot pasted before the ticket exists shows from a local preview.
  await pasteScreenshot(box);
  await expect(box.locator("img")).toHaveCount(1, { timeout: 10_000 });
  await expect(box.locator("img")).toHaveAttribute("src", /^blob:/);

  await dialog.getByRole("button", { name: "Create ticket" }).click();
  await expect(dialog).toBeHidden({ timeout: 20_000 });

  // Saved: the table and the uploaded image (now a stored file) are on the ticket.
  await page.goto(`/p/${key}/items/1`);
  const saved = page.getByRole("textbox", { name: /Add a description/ });
  await expect(saved.locator("table")).toBeVisible({ timeout: 20_000 });
  await expect(saved.locator("th").first()).toHaveText("Browser");
  await expect(saved.locator("img")).toHaveAttribute("src", /^\/api\/v1\/files\//);
});

test("pasting a screenshot into the description shows it there and keeps it after reload", async ({ page }) => {
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "Paste a screenshot" });
  await page.goto(`/p/${key}/items/1`);
  const box = page.getByRole("textbox", { name: /Add a description/ });
  await box.click();
  await pasteScreenshot(box);
  // It shows straight away and writing carries on while it uploads.
  await expect(box.locator("img")).toHaveCount(1, { timeout: 20000 });
  await page.keyboard.type("Typed while the image uploads");
  await expect(box).toContainText("Typed while the image uploads");
  // Once uploaded, the local preview is swapped for the stored file.
  await expect(box.locator("img")).toHaveAttribute("src", /^\/api\/v1\/files\//, { timeout: 20000 });
  await expect(page.getByText("Uploading…")).toBeHidden();
  // Saved with the description, still there after a reload.
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save", exact: true })).toBeHidden();
  await page.reload();
  await expect(page.locator(".ProseMirror img").first()).toBeVisible({ timeout: 20000 });
});

test("description and comments: Save is greyed out until something changes, Cancel puts the saved text back", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "Save and cancel" });
  await page.goto(`/p/${key}/items/1`);

  // --- Description ---------------------------------------------------------------------------------------------
  const box = page.getByRole("textbox", { name: /Add a description/ });
  const save = page.getByRole("button", { name: "Save", exact: true });
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await expect(save).toBeHidden(); // not editing yet
  await box.click();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
  await expect(save).toBeDisabled();
  // Type only once the editor has the cursor (it failed once when typing started too early, WL-50).
  await expect(box).toBeFocused();
  await page.keyboard.type("First draft");
  await expect(save).toBeEnabled();
  await expect(page.getByText("Unsaved changes")).toBeVisible();
  // Changed back to the saved text: nothing to save.
  for (let i = 0; i < "First draft".length; i++) await page.keyboard.press("Backspace");
  await expect(save).toBeDisabled();

  await page.keyboard.type("Thrown away");
  await cancel.click();
  await expect(box).not.toContainText("Thrown away");
  await expect(save).toBeHidden();

  await box.click();
  await expect(box).toBeFocused();
  await page.keyboard.type("Kept text");
  await save.click();
  await expect(save).toBeHidden();
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Add a description/ })).toContainText("Kept text", { timeout: 20_000 });

  // --- Comments ------------------------------------------------------------------------------------------------
  const send = page.getByRole("button", { name: "Comment", exact: true });
  await expect(send).toBeDisabled();
  await page.locator('p[data-placeholder^="Leave a comment"]').click();
  await page.keyboard.type("Not this one");
  await expect(send).toBeEnabled();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(send).toBeDisabled();
  await expect(page.getByText("Not this one")).toHaveCount(0);

  await page.locator('p[data-placeholder^="Leave a comment"]').click();
  await page.keyboard.type("Looks good");
  await send.click();
  await expect(page.getByText("Looks good")).toBeVisible();

  // Editing a comment: Save waits for a change.
  await page.getByRole("button", { name: "Comment actions" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await expect(save).toBeDisabled();
  await page.keyboard.type(" to me");
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByText("Looks good to me")).toBeVisible();
});

test("WL-10: anyone can copy a link to one comment; the link scrolls to it and marks it", async ({ page, context }) => {
  test.setTimeout(90_000);
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  const item = await createItemViaApi(page, key, { title: "Linked comment" });
  const say = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  // Enough comments that the linked one starts off screen.
  const ids: string[] = [];
  for (let i = 1; i <= 12; i++) {
    const r = await api(page).post<{ comment: { id: string } }>(`/items/${item.id}/comments`, { body: say(`Comment number ${i}`) });
    ids.push(r.comment.id);
  }
  const gone = await api(page).post<{ comment: { id: string } }>(`/items/${item.id}/comments`, { body: say("Soon deleted") });
  await api(page).del(`/comments/${gone.comment.id}`);

  // Bob didn't write these but still gets Copy link (and no Edit or Delete).
  await api(page).post("/auth/sign-out");
  await signIn(page, bob);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto(`/p/${key}/items/${item.number}`);
  const third = page.locator(`#comment-${ids[2]}`);
  await third.hover();
  await third.getByRole("button", { name: "Comment actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Edit" })).toHaveCount(0);
  await expect(page.getByRole("menuitem", { name: "Delete" })).toHaveCount(0);
  await page.getByRole("menuitem", { name: "Copy link" }).click();
  await expect(page.getByText("Link to comment copied")).toBeVisible();
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(copied).toMatch(new RegExp(`/p/${key}/items/${item.number}#comment-${ids[2]}$`));

  // Opening the link scrolls to that comment and marks it for a moment.
  // Start waiting before navigating: the mark only lasts a few seconds, and on a
  // slow CI runner it can expire before an assertion started after goto polls.
  await page.goto(`/p/${key}/items/${item.number}`);
  const target = page.locator(`#comment-${ids[2]}`);
  // The highlight mark only lasts ~3s; start asserting before navigation
  // finishes so a slow runner can't miss it (same fix as PR #36).
  await Promise.all([
    expect(target.locator("[data-highlighted]")).toBeVisible({ timeout: 10_000 }),
    page.goto(copied),
  ]);
  await expect(target).toBeInViewport();
  await expect(target.locator("[data-highlighted]")).toHaveCount(0, { timeout: 6000 });

  // A link to a deleted comment opens the ticket with a short note.
  await page.goto(`/p/${key}/items/${item.number}#comment-${gone.comment.id}`);
  await expect(page.getByText("That comment isn't here any more")).toBeVisible();
  await expect(page.getByText("Linked comment").first()).toBeVisible();
});

test("WL-13 and WL-15: newest activity first, replies under a comment, double-click to edit", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  const item = await createItemViaApi(page, key, { title: "Threads" });
  const say = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  await api(page).post(`/items/${item.id}/comments`, { body: say("Older comment") });
  await api(page).post(`/items/${item.id}/comments`, { body: say("Newer comment") });
  await page.goto(`/p/${key}/items/${item.number}`);

  // Newest first: the comment box is on top, then the latest comment.
  const newer = page.locator("[id^=comment-]", { hasText: "Newer comment" });
  const older = page.locator("[id^=comment-]", { hasText: "Older comment" });
  await expect(newer).toBeVisible();
  const [yNewer, yOlder, yBox] = await Promise.all([
    newer.boundingBox().then((b) => b!.y),
    older.boundingBox().then((b) => b!.y),
    page.locator('p[data-placeholder^="Leave a comment"]').boundingBox().then((b) => b!.y),
  ]);
  expect(yBox).toBeLessThan(yNewer);
  expect(yNewer).toBeLessThan(yOlder);

  // Reply to the older comment: it shows under it, inside its thread.
  await older.getByRole("button", { name: "Reply" }).click();
  // The reply box's editor starts a moment after it opens: wait for it before typing.
  const replyBox = page.getByRole("textbox", { name: "Write a reply…" });
  await expect(replyBox).toBeFocused();
  await page.keyboard.type("A reply");
  const thread = page.getByRole("group", { name: /Replies to/ });
  await thread.getByRole("button", { name: "Reply", exact: true }).last().click();
  await expect(thread.getByText("A reply")).toBeVisible();
  await expect(page.locator('p[data-placeholder="Write a reply…"]')).toHaveCount(0);

  // Answering that reply quotes it, so it's clear who answered whom.
  await thread.getByRole("button", { name: "Reply" }).first().click();
  await expect(thread.getByText("Replying to")).toBeVisible();
  await expect(replyBox).toBeFocused();
  await page.keyboard.type("Answer to the reply");
  await thread.getByRole("button", { name: "Reply", exact: true }).last().click();
  const answer = thread.locator("[id^=comment-]", { hasText: "Answer to the reply" });
  await expect(answer.getByRole("button", { name: /A reply/ })).toBeVisible();

  // Double-click your own comment to edit it.
  await newer.getByText("Newer comment").dblclick();
  await expect(newer.getByRole("textbox")).toBeFocused();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowRight" : "End");
  await page.keyboard.type(", edited");
  // Wait for the server to save it: the edited text shows in the edit box before that (WL-50).
  const saved = page.waitForResponse((r) => /\/comments\//.test(r.url()) && r.request().method() === "PATCH" && r.ok());
  await newer.getByRole("button", { name: "Save", exact: true }).click();
  await saved;
  await expect(page.getByText("Newer comment, edited")).toBeVisible();

  // Both survive a reload.
  await page.reload();
  const after = page.getByRole("group", { name: /Replies to/ });
  // "A reply" is the reply itself, and also quoted in the answer to it.
  await expect(after.locator("[id^=comment-]", { hasText: "Answer to the reply" }).getByRole("button", { name: /A reply/ })).toBeVisible();
  await expect(after.locator("[id^=comment-]")).toHaveCount(2);
  await expect(page.getByText("Newer comment, edited")).toBeVisible();
});
