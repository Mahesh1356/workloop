import { test, expect, createUser, signIn, createProjectViaApi, createItemViaApi } from "./fixtures";
import { textToTiptap } from "@/lib/shared/tiptap-text";

// A checklist made outside the editor (here the same conversion the AI connection uses)
// shows each box on the same line as its text.
test("checklist from the AI connection: box and text on one line", async ({ page }) => {
  const user = await createUser("member", "checklist");
  await signIn(page, user);
  const project = await createProjectViaApi(page, { method: "kanban" });
  const item = await createItemViaApi(page, project.key, {
    title: "Release",
    description: textToTiptap("Steps:\n\n- [ ] Run the tests\n- [x] Update the changelog"),
  });
  await page.goto(`/p/${project.key}/items/${item.number}`);
  const row = page.locator('ul[data-type="taskList"] > li').filter({ hasText: "Run the tests" });
  await expect(row).toBeVisible();
  const box = await row.locator("input[type=checkbox]").boundingBox();
  const text = await row.locator("> div p").boundingBox();
  expect(box && text).toBeTruthy();
  // Same line: the text's vertical middle falls inside the checkbox's height.
  const mid = text!.y + text!.height / 2;
  expect(mid).toBeGreaterThan(box!.y - 4);
  expect(mid).toBeLessThan(box!.y + box!.height + 4);
  expect(text!.x).toBeGreaterThan(box!.x);
  await expect(page.locator('ul[data-type="taskList"] > li[data-checked="true"] > div')).toHaveCSS("text-decoration-line", "line-through");
});
