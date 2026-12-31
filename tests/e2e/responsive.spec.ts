import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";
import type { Page } from "@playwright/test";

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "phone");
});

/** The page itself must not scroll sideways (inner containers like the board may). */
async function expectNoPageOverflow(page: Page) {
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), { message: "page scrolls sideways" })
    .toBeLessThanOrEqual(1);
}

test("journey 14: phone layout — sidebar sheet, board, full-screen ticket, no sideways page scroll", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, user);
  const project = await createProjectViaApi(page, { method: "kanban", name: `Phone ${Date.now().toString(36)}` });
  const meta = await api(page).get<{ statuses: { id: string; name: string }[] }>(`/projects/${project.key}/items/meta`);
  await createItemViaApi(page, project.key, { title: "Tap me on a phone", status_id: meta.statuses.find((s) => s.name === "To do")!.id, assignee_id: user.id });
  // The sidebar lists 5 projects A–Z after starred ones; other journeys add workspace projects, so star this one to keep it in view.
  await api(page).put("/me/shortcuts", { kind: "project", id: project.id, starred: true });

  // My work
  await page.goto("/my-work");
  await expect(page.locator("h1").first()).toBeVisible();
  await expect(page.getByText("Tap me on a phone")).toBeVisible();
  await expectNoPageOverflow(page);

  // Sidebar opens as a sheet; navigate to the board from it
  await page.getByRole("button", { name: "Toggle Sidebar" }).click();
  const sidebar = page.getByRole("dialog", { name: "Sidebar" });
  await expect(sidebar).toBeVisible();
  await sidebar.getByRole("button", { name: project.name, exact: true }).click();
  await sidebar.getByRole("link", { name: "Board", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/p/${project.key}/board`));
  await expect(sidebar).toBeHidden();

  // Board scrolls inside its own container
  const card = page.locator(`[aria-roledescription="Draggable ticket"][aria-label="${project.key}-1 Tap me on a phone"]`);
  await expect(card).toBeVisible();
  await expectNoPageOverflow(page);

  // The ticket opens full screen
  await card.click();
  const sheet = page.getByRole("dialog", { name: `${project.key}-1` });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("textbox", { name: "Title" })).toHaveValue("Tap me on a phone");
  await expect.poll(async () => (await sheet.boundingBox())?.width).toBeGreaterThanOrEqual(374);
  await expectNoPageOverflow(page);
  // Nothing inside the sheet is wider than the screen either
  const sheetOverflow = await sheet.evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(sheetOverflow).toBeLessThanOrEqual(1);
});
