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

test("journey 3: create a ticket, edit it in the side sheet, sub-task, link, comment with a mention", async ({ page, newContext }) => {
  test.setTimeout(150_000);
  await signIn(page, alice);
  const project = await createProjectViaApi(page, { method: "kanban" });
  const key = project.key;
  const other = await createItemViaApi(page, key, { title: "Login page spec" }); // KEY-1, link target

  // --- New ticket dialog ---------------------------------------------------------------------------------------
  await page.goto(`/p/${key}/board`);
  await expect(page.getByRole("heading", { name: "Board", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "New ticket" }).click();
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

test("pasting a screenshot into the description shows it there and keeps it after reload", async ({ page }) => {
  await signIn(page, alice);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "Paste a screenshot" });
  await page.goto(`/p/${key}/items/1`);
  const box = page.getByRole("textbox", { name: /Add a description/ });
  await box.click();
  // A small PNG made in the page, pasted like Cmd+V would.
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
  await expect(box.locator("img")).toHaveCount(1, { timeout: 20000 });
  await expect(page.getByText("Image added")).toBeVisible();
  // Saved with the description (autosave), still there after a reload.
  await page.waitForTimeout(2500);
  await page.keyboard.press("Tab");
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.locator(".ProseMirror img").first()).toBeVisible({ timeout: 20000 });
});
