import { test, expect, createUser, signIn, createProjectViaApi, createItemViaApi, makePng, type E2EUser } from "./fixtures";

let user: E2EUser;

test.beforeAll(async () => {
  // Admin: Media library is in Settings.
  user = await createUser("admin", "media");
});

test("journey 13: attach an image to a ticket, remove it from the media library with a note", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, user);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, key, { title: "Login screen glitch" });
  // The browser compresses images before upload (PNG becomes WebP), so match on the base name.
  const base = `e2e-shot-${Date.now().toString(36)}`;
  const fileName = `${base}.png`;

  // Attach through the Attach button's file chooser
  await page.goto(`/p/${key}/list?item=${key}-1`);
  const sheet = page.getByRole("dialog", { name: `${key}-1` });
  const attachments = sheet.getByTestId("section-attachments");
  await expect(attachments).toBeVisible();
  const chooser = page.waitForEvent("filechooser");
  await attachments.getByRole("button", { name: "Attach", exact: true }).click();
  await (await chooser).setFiles({ name: fileName, mimeType: "image/png", buffer: makePng(64) });

  const openBtn = attachments.getByRole("button", { name: new RegExp(`^Open ${base}\\.`) });
  await expect(openBtn).toBeVisible({ timeout: 30_000 });
  const thumb = openBtn.locator("img");
  await expect(thumb).toBeVisible();
  await expect.poll(() => thumb.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

  // Remove it from the media library, with a note
  await sheet.getByRole("button", { name: "Close" }).first().click();
  await expect(sheet).toBeHidden();
  await page.goto("/settings");
  await page.getByRole("link", { name: "Media library" }).click();
  await expect(page).toHaveURL(/\/settings\/media/);
  await page.getByRole("textbox", { name: "Search files" }).fill(base);
  const row = page.getByRole("listitem").filter({ hasText: base });
  await expect(row).toHaveCount(1);
  await row.getByRole("button", { name: new RegExp(`^Actions for ${base}`) }).first().click();
  await page.getByRole("menuitem", { name: "Remove file" }).click();
  const dialog = page.getByRole("dialog", { name: new RegExp(`^Remove “${base}`) });
  await dialog.getByLabel(/What was it\?/).fill("Login error before the fix");
  await dialog.getByRole("button", { name: "Remove file" }).click();
  await expect(dialog).toBeHidden();

  // The ticket keeps a placeholder with the note. Go back in-app: a full reload within 15 s can restore the
  // ticket's attachment list from the IndexedDB query cache as if fresh (see README, "Stale list after a full reload").
  // Back twice: from the Media library to Settings, then to the list.
  await page.goBack();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/p/${key}/list`));
  await page.locator("tbody tr").filter({ hasText: "Login screen glitch" }).getByText("Login screen glitch").click();
  await expect(page.getByRole("dialog", { name: `${key}-1` }).getByTestId("section-attachments")).toContainText("Image removed: Login error before the fix");
});
