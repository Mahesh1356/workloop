import { test, expect, createUser, signIn, api, type E2EUser } from "./fixtures";
import type { Page } from "@playwright/test";

let alice: E2EUser;
let bob: E2EUser;

test.beforeAll(async () => {
  [alice, bob] = await Promise.all([createUser("member", "docsa"), createUser("member", "docsb")]);
});

const editor = (page: Page) => page.getByRole("textbox", { name: "Page content" });
/** The page text without other people's caret labels (rendered inside the editor). */
const docText = (page: Page) =>
  editor(page).evaluate((el) => {
    const c = el.cloneNode(true) as HTMLElement;
    c.querySelectorAll("[class*=collaboration-caret]").forEach((n) => n.remove());
    return (c.textContent ?? "").trim();
  });
const saveBadge = (page: Page) => page.locator("span[aria-live=polite]").first();

/** Type at the end of the page body and wait until the save badge says Saved again. */
async function typeAndSave(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(text);
  await expect(saveBadge(page)).not.toHaveText(/Saved/, { timeout: 5000 }).catch(() => {}); // may flip fast
  await expect(saveBadge(page)).toHaveText(/Saved/, { timeout: 20_000 });
}

async function createSpaceAndPage(page: Page, name: string, title: string, body?: string) {
  const { space } = await api(page).post<{ space: { id: string } }>("/spaces", { name });
  const { doc } = await api(page).post<{ doc: { id: string } }>("/docs", { space_id: space.id, title });
  if (body) {
    await page.goto(`/docs/${space.id}/${doc.id}`);
    await expect(editor(page)).toBeVisible();
    await typeAndSave(page, body);
  }
  return { spaceId: space.id, docId: doc.id };
}

test("WL-139: open Docs tabs switch pages, preserve edits, and close to a neighbour", async ({ page }) => {
  await signIn(page, alice);
  const first = await createSpaceAndPage(page, `Tabs ${Date.now().toString(36)}`, "First tab");
  const { doc: second } = await api(page).post<{ doc: { id: string } }>("/docs", { space_id: first.spaceId, title: "Second tab" });
  const otherSpaceName = `Other tabs ${Date.now().toString(36)}`;
  const third = await createSpaceAndPage(page, otherSpaceName, "Third tab");
  const firstUrl = `/docs/${first.spaceId}/${first.docId}`;
  const secondUrl = `/docs/${first.spaceId}/${second.id}`;
  const tabs = page.getByRole("navigation", { name: "Open documents" });
  const firstTab = tabs.getByRole("link", { name: "First tab", exact: true });
  const secondTab = tabs.getByRole("link", { name: "Second tab", exact: true });
  const thirdTab = tabs.getByRole("link", { name: "Third tab", exact: true });

  await page.goto(firstUrl);
  await expect(firstTab).toHaveAttribute("aria-current", "page");
  const tree = page.getByRole("complementary", { name: "Pages in this space" });
  let release!: () => void;
  const loading = new Promise<void>((resolve) => { release = resolve; });
  await page.route(`**/api/v1/docs/${second.id}`, async (route) => {
    await loading;
    await route.continue();
  });
  try {
    await tree.getByText("Second tab", { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`${secondUrl}$`));
    await expect(secondTab).toHaveAttribute("aria-current", "page");
    await expect(firstTab).toBeVisible();
    await expect(tree).toBeVisible();
    await expect(editor(page)).toHaveCount(0);
  } finally {
    release();
  }
  await editor(page).click();
  await page.keyboard.insertText("An edit before switching tabs");
  await firstTab.click();
  await expect(firstTab).toHaveAttribute("aria-current", "page");
  await secondTab.click();
  await expect(editor(page)).toContainText("An edit before switching tabs");
  await expect(tabs.getByRole("link")).toHaveCount(2);

  await page.goto(`/docs/${third.spaceId}`);
  await expect(firstTab).toBeVisible();
  await expect(secondTab).toBeVisible();
  await expect(tabs.locator('[aria-current="page"]')).toHaveCount(0);
  await tree.getByText("Third tab", { exact: true }).click();
  await expect(thirdTab).toHaveAttribute("aria-current", "page");
  await expect(tabs.getByRole("button", { name: "Close Third tab" })).toBeVisible();
  await expect(tabs.getByRole("link")).toHaveCount(3);
  await secondTab.click();
  await expect(secondTab).toHaveAttribute("aria-current", "page");
  await page.reload();
  await expect(secondTab).toHaveAttribute("aria-current", "page");
  await expect(thirdTab).toBeVisible();
  await tabs.getByRole("button", { name: "Close Third tab" }).click();
  await expect(tabs.getByRole("link")).toHaveCount(2);
  await tabs.getByRole("button", { name: "Close Second tab" }).click();
  await expect(page).toHaveURL(new RegExp(`${firstUrl}$`));
  await expect(firstTab).toHaveAttribute("aria-current", "page");
  await expect(secondTab).toHaveCount(0);
  await tabs.getByRole("button", { name: "Close First tab" }).click();
  await expect(page).toHaveURL(/\/docs$/);
});

test("journey 7: space, nested pages, editing that survives a reload, version history restore", async ({ page }) => {
  test.setTimeout(150_000);
  await signIn(page, alice);
  const spaceName = `Handbook ${Date.now().toString(36)}`;

  // Space through the sidebar dialog
  await page.getByRole("button", { name: "New space" }).click();
  const dialog = page.getByRole("dialog", { name: "New docs space" });
  await dialog.getByLabel("Name").fill(spaceName);
  await dialog.getByRole("button", { name: "Create space" }).click();
  await expect(page).toHaveURL(/\/docs\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: spaceName })).toBeVisible();

  // First page
  await page.getByRole("button", { name: /Create the first page|New page/ }).first().click();
  await expect(page).toHaveURL(/\/docs\/[0-9a-f-]{36}\/[0-9a-f-]{36}/);
  const parentUrl = page.url().replace(/\?.*$/, "");
  const title = page.getByRole("textbox", { name: "Page title" });
  await title.fill("Team handbook");
  await title.press("Enter");
  await typeAndSave(page, "Hello from the first version.");
  const tree = page.getByRole("tree", { name: "Pages" });
  await expect(tree.getByRole("treeitem").filter({ hasText: "Team handbook" })).toBeVisible();

  // Nested sub-page
  const parentRow = tree.getByRole("treeitem").filter({ hasText: "Team handbook" });
  await parentRow.hover();
  await parentRow.getByRole("button", { name: "Add sub-page", exact: true }).click();
  await expect(page).toHaveURL((u) => u.toString().replace(/\?.*$/, "") !== parentUrl);
  await page.getByRole("textbox", { name: "Page title" }).fill("Onboarding");
  await page.getByRole("textbox", { name: "Page title" }).press("Enter");
  await typeAndSave(page, "Day one checklist.");
  const child = tree.getByRole("treeitem").filter({ hasText: "Onboarding" });
  await expect(child).toBeVisible();
  await expect(parentRow).toHaveAttribute("aria-expanded", "true");
  // Indented under its parent
  const indent = await child.evaluate((li) => parseFloat((li.querySelector("[style]") as HTMLElement).style.paddingLeft));
  const parentIndent = await parentRow.evaluate((li) => parseFloat((li.querySelector("[style]") as HTMLElement).style.paddingLeft));
  expect(indent).toBeGreaterThan(parentIndent);

  // Back to the parent, reload, text is still there
  await parentRow.getByRole("link", { name: "Team handbook" }).click();
  await expect(page).toHaveURL(parentUrl);
  await page.reload();
  await expect(editor(page)).toContainText("Hello from the first version.");
  await expect(page.getByRole("textbox", { name: "Page title" })).toHaveValue("Team handbook");

  // Name the current version, edit more, then restore the named one
  await page.getByRole("button", { name: "Version history" }).click();
  const history = page.getByRole("dialog", { name: "Version history" });
  await history.getByRole("button", { name: "Name the current version" }).click();
  await history.getByPlaceholder("e.g. Spec approved").fill("First draft");
  await history.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Version named")).toBeVisible();
  await history.getByRole("button", { name: "Close" }).click();
  await expect(history).toBeHidden();

  await typeAndSave(page, " Second version text.");
  await expect(editor(page)).toContainText("Second version text.");

  await page.getByRole("button", { name: "Version history" }).click();
  await history.getByRole("button", { name: /First draft/ }).click();
  await history.getByRole("button", { name: "Restore", exact: true }).click();
  const confirm = page.getByRole("alertdialog", { name: "Restore this version?" });
  await confirm.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByText("Version restored")).toBeVisible();
  await history.getByRole("button", { name: "Close" }).click();
  await expect(history).toBeHidden();
  await expect(editor(page)).not.toContainText("Second version text.");
  await expect(editor(page)).toContainText("Hello from the first version.");

  // The restore was saved
  await page.reload();
  await expect(editor(page)).toContainText("Hello from the first version.");
  await expect(editor(page)).not.toContainText("Second version text.");
});

test("journey 8: live docs — typing in one browser shows up in another", async ({ page, newContext }) => {
  test.setTimeout(120_000);
  await signIn(page, alice);
  const { spaceId, docId } = await createSpaceAndPage(page, `Live ${Date.now().toString(36)}`, "Live notes");

  const bobCtx = await newContext();
  const bobPage = await bobCtx.newPage();
  await signIn(bobPage, bob);

  await page.goto(`/docs/${spaceId}/${docId}`);
  await bobPage.goto(`/docs/${spaceId}/${docId}`);
  await expect(editor(page)).toBeVisible();
  await expect(editor(bobPage)).toBeVisible();
  // Both are connected live
  await expect(page.getByLabel("Live", { exact: true })).toBeVisible({ timeout: 20_000 });
  await expect(bobPage.getByLabel("Live", { exact: true })).toBeVisible({ timeout: 20_000 });

  await editor(page).click();
  await page.keyboard.type("Alice was here.");
  await expect(editor(bobPage)).toContainText("Alice was here.", { timeout: 5000 });

  await editor(bobPage).click();
  await bobPage.keyboard.press("ControlOrMeta+End");
  await bobPage.keyboard.type(" Bob too.");
  await expect(editor(page)).toContainText("Bob too.", { timeout: 5000 });
  // Both end with the same text.
  await expect.poll(() => docText(page)).toBe("Alice was here. Bob too.");
  await expect.poll(() => docText(bobPage)).toBe("Alice was here. Bob too.");
});

test("journey 9: public doc link opens signed out, and stops working when turned off", async ({ page, newContext }) => {
  test.setTimeout(120_000);
  await signIn(page, alice);
  const { spaceId, docId } = await createSpaceAndPage(page, `Public ${Date.now().toString(36)}`, "Release notes", "Version 1.0 is out.");

  await page.goto(`/docs/${spaceId}/${docId}`);
  await page.getByRole("button", { name: "Share" }).click();
  const toggle = page.getByRole("switch", { name: "Public link" });
  await toggle.click();
  await expect(toggle).toHaveAttribute("data-state", "checked");
  const linkBox = page.getByRole("textbox", { name: "Public link" });
  await expect(linkBox).toHaveValue(/\/share\/.+/);
  const url = await linkBox.inputValue();

  const anon = await (await newContext()).newPage();
  await anon.goto(url);
  await expect(anon.getByRole("heading", { name: "Release notes" })).toBeVisible();
  await expect(anon.getByText("Version 1.0 is out.")).toBeVisible();

  await toggle.click();
  await expect(toggle).toHaveAttribute("data-state", "unchecked");
  await expect(page.getByText("Public link turned off")).toBeVisible();

  await anon.reload();
  await expect(anon.getByRole("heading", { name: "This page isn't available" })).toBeVisible();
  await expect(anon.getByText("Version 1.0 is out.")).toHaveCount(0);
});

test("WL-12: formulas, collapsible sections, emoji, colour, find and outline on a page", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, alice);
  const { spaceId, docId } = await createSpaceAndPage(page, `Blocks ${Date.now().toString(36)}`, "Every block");
  await page.goto(`/docs/${spaceId}/${docId}`);
  await expect(editor(page)).toBeVisible();

  // A heading for the outline, then a formula from the "/" menu (asked in a box at the cursor).
  await editor(page).click();
  await page.keyboard.type("## Energy\n");
  await page.keyboard.type("/formula");
  await page.getByRole("option", { name: /^Formula/ }).click();
  const ask = page.getByRole("group", { name: "Formula" });
  // Typing goes straight into the box, not into the page behind it.
  await expect(ask.getByRole("textbox")).toBeFocused();
  await page.keyboard.type("E = mc^2");
  await page.keyboard.press("Enter");
  await expect(editor(page).locator(".katex").first()).toBeVisible();

  // A collapsible section.
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("/collapsible");
  await page.getByRole("option", { name: /Collapsible section/ }).click();
  await page.keyboard.type("Details title");
  await expect(editor(page).locator('[data-type="details"]')).toBeVisible();

  // ":" emoji goes in as the character itself.
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Ship it :rocket");
  await page.getByRole("option", { name: /:rocket:/ }).click();
  await expect(editor(page)).toContainText("Ship it 🚀");

  // Highlight the word "Ship" from the toolbar over the selection. Select it
  // with the keyboard: a double-click on the line lands past the text.
  await editor(page).getByText("Ship it").click();
  // Start of the line: Home doesn't move the cursor on macOS (WL-50).
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowLeft" : "Home");
  for (let i = 0; i < 4; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.getByRole("button", { name: "Colour and highlight" }).click();
  await page.getByRole("button", { name: "Highlight: Yellow" }).click();
  await expect(editor(page).locator("mark")).toHaveText("Ship");

  // Find in page counts matches.
  await page.keyboard.press("ControlOrMeta+f");
  const find = page.getByRole("search", { name: "Find in page" });
  await find.getByRole("textbox", { name: "Find in page" }).fill("it");
  await expect(find).toContainText(/of \d+/);
  await find.getByRole("textbox", { name: "Find in page" }).press("Escape");
  await expect(find).toBeHidden();

  // The outline lists the heading.
  await page.getByRole("button", { name: "Outline" }).click();
  await expect(page.getByRole("navigation", { name: "Page outline" }).getByRole("button", { name: "Energy" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Everything is still there after a reload.
  await expect(saveBadge(page)).toHaveText(/Saved/, { timeout: 20_000 });
  await page.reload();
  await expect(editor(page).locator(".katex").first()).toBeVisible();
  await expect(editor(page).locator('[data-type="details"]')).toBeVisible();
  await expect(editor(page).locator("mark")).toHaveText("Ship");
  await expect(editor(page)).toContainText("🚀");
});

test("a picture pasted into a page shows in place with Uploading… while you keep writing, then stays after reload", async ({ page }) => {
  test.setTimeout(90_000);
  await signIn(page, alice);
  const { spaceId, docId } = await createSpaceAndPage(page, `Pictures ${Date.now().toString(36)}`, "Screenshots");
  await page.goto(`/docs/${spaceId}/${docId}`);
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await editor(page).evaluate(async (el) => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 40;
    c.getContext("2d")!.fillRect(0, 0, 64, 40);
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), "image/png"));
    const dt = new DataTransfer();
    dt.items.add(new File([blob], "screenshot.png", { type: "image/png" }));
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  // The preview is there at once, and typing carries on while it uploads.
  await expect(editor(page).locator("img").first()).toBeVisible({ timeout: 10_000 });
  await page.keyboard.type("Typed during the upload");
  await expect(editor(page)).toContainText("Typed during the upload");
  // Then the stored image replaces the preview, with no toast.
  await expect(editor(page).locator('img[src^="/api/v1/files/"]')).toHaveCount(1, { timeout: 20_000 });
  await expect(page.getByText("Uploading…")).toBeHidden();
  await expect(page.getByText("Image added")).toHaveCount(0);
  // Describe it in the alt text box joined to the bottom of the picture.
  const pic = editor(page).locator('img[src^="/api/v1/files/"]');
  await expect(pic).toHaveAttribute("alt", "");
  await page.getByRole("textbox", { name: "Alt text" }).fill("A dark rectangle");
  await page.getByRole("textbox", { name: "Alt text" }).press("Enter");
  await expect(pic).toHaveAttribute("alt", "A dark rectangle");
  await expect(saveBadge(page)).toHaveText(/Saved/, { timeout: 20_000 });
  await page.reload();
  await expect(editor(page).locator('img[src^="/api/v1/files/"]')).toHaveCount(1, { timeout: 20_000 });
  await expect(editor(page).locator('img[src^="/api/v1/files/"]')).toHaveAttribute("alt", "A dark rectangle");
  await expect(editor(page)).toContainText("Typed during the upload");
});

test("WL-138: Markdown paste and files stay editable in one block and render on a shared page", async ({ page, newContext }) => {
  await signIn(page, alice);
  const { spaceId, docId } = await createSpaceAndPage(page, `Markdown ${Date.now().toString(36)}`, "Markdown notes");
  await page.goto(`/docs/${spaceId}/${docId}`);
  const content = editor(page);
  await content.click();
  await content.evaluate((el) => {
    const data = new DataTransfer();
    data.setData("text/plain", "## Pasted heading\n\n- [x] Editable task\n\n| Column |\n| --- |\n| Value |");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(content.getByRole("heading", { name: "Pasted heading" })).toBeVisible();
  await expect(content.getByRole("checkbox")).toBeChecked();
  await expect(content.getByRole("cell", { name: "Value" })).toBeVisible();

  await content.evaluate((el) => {
    const data = new DataTransfer();
    data.items.add(new File(["# Attached heading\n\n**Preview text**"], "notes.md", { type: "text/plain" }));
    data.setData("text/plain", "notes.md");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(content.getByRole("textbox", { name: "Markdown editor" }).getByRole("heading", { name: "Attached heading" })).toBeVisible({ timeout: 20_000 });
  await expect(content.getByRole("link", { name: "Download notes.md" })).toBeVisible();

  const attached = content.locator('[data-type="markdownFile"]').filter({ hasText: "notes.md" });
  const attachedEditor = attached.getByRole("textbox", { name: "Markdown editor" });
  const heading = attachedEditor.getByRole("heading", { name: "Attached heading" });
  await heading.click();
  await heading.evaluate((el) => {
    const range = document.createRange();
    range.selectNodeContents(el);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
  });
  await page.keyboard.insertText("Edited file heading");
  await expect(attachedEditor.getByRole("heading", { name: "Edited file heading" })).toBeVisible();
  await expect(attached.getByRole("link", { name: "Download notes.md" })).toBeVisible();

  await content.locator(":scope > p").last().click();
  await page.keyboard.type("/markdown");
  await page.getByRole("option", { name: /^Markdown / }).click();
  const draft = content.getByRole("textbox", { name: "Markdown editor" }).last();
  await draft.locator("p").click();
  await page.keyboard.type("**Typed bold** and *typed italic*");
  await expect(draft.locator("strong")).toHaveText("Typed bold");
  await expect(draft.locator("em")).toHaveText("typed italic");
  await page.keyboard.press("Enter");
  await page.keyboard.type("[Typed link](https://example.com)");
  await expect(draft.getByRole("link", { name: "Typed link" })).toHaveAttribute("href", "https://example.com");
  await page.keyboard.press("Enter");
  await content.evaluate((el) => {
    const data = new DataTransfer();
    data.setData("text/plain", "## Pasted block\n\n**Bold** and *italic*");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(draft.getByRole("heading", { name: "Pasted block" })).toBeVisible();
  await expect(draft.locator("strong").last()).toHaveText("Bold");
  await expect(draft.locator("em").last()).toHaveText("italic");
  await expect(draft).not.toContainText("**");
  await expect(saveBadge(page)).toHaveText(/Saved/, { timeout: 20_000 });
  await page.reload();
  await expect(attachedEditor.getByRole("heading", { name: "Edited file heading" })).toBeVisible({ timeout: 20_000 });
  await expect(draft.getByRole("heading", { name: "Pasted block" })).toBeVisible();

  await page.getByRole("button", { name: "Share" }).click();
  const toggle = page.getByRole("switch", { name: "Public link" });
  await toggle.click();
  const linkBox = page.getByRole("textbox", { name: "Public link" });
  await expect(linkBox).toHaveValue(/\/share\/.+/);
  const reader = await newContext();
  try {
    const anon = await reader.newPage();
    await anon.goto(await linkBox.inputValue());
    await expect(anon.getByRole("heading", { name: "Edited file heading" })).toBeVisible();
    await expect(anon.getByRole("heading", { name: "Pasted block" })).toBeVisible();
    const download = anon.getByRole("link", { name: "notes.md" });
    await expect(download).toHaveAttribute("href", /\/api\/v1\/public\/docs\/.+\/files\//);
    const downloadUrl = await download.getAttribute("href");
    const previewUrl = new URL(downloadUrl!, anon.url());
    previewUrl.search = "?preview=markdown";
    await toggle.click();
    await expect(toggle).toHaveAttribute("data-state", "unchecked");
    await expect.poll(async () => (await reader.request.get(previewUrl.href)).status()).toBe(404);
  } finally {
    await reader.close();
  }
});
