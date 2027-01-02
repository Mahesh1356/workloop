import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";
import type { Locator, Page } from "@playwright/test";

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "board");
});

/** Drag with real mouse events, in small steps, so dnd-kit's MouseSensor (6 px activation) picks it up. */
async function drag(page: Page, from: Locator, to: Locator, where: "top" | "center" = "center") {
  const a = await from.boundingBox();
  const b = await to.boundingBox();
  if (!a || !b) throw new Error("drag: element not visible");
  const sx = a.x + a.width / 2;
  const sy = a.y + a.height / 2;
  const tx = b.x + b.width / 2;
  const ty = where === "top" ? b.y + Math.min(8, b.height / 4) : b.y + b.height / 2;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 4, sy + 4, { steps: 4 });
  await page.mouse.move(sx + 12, sy + 12, { steps: 4 });
  await page.mouse.move(tx, ty, { steps: 20 });
  await page.mouse.move(tx, ty + 1, { steps: 2 });
  await page.mouse.up();
}

const column = (page: Page, name: string) => page.locator(`section[aria-label="${name}"]`);
const cardsIn = (col: Locator) => col.locator('[aria-roledescription="Draggable ticket"]');
const titlesIn = (col: Locator) => cardsIn(col).evaluateAll((els) => els.map((e) => (e.getAttribute("aria-label") ?? "").replace(/^\S+ /, "")));

test("WL-142: Board columns follow Workflow and keep equal widths", async ({ page }) => {
  await signIn(page, user);
  const { key } = await createProjectViaApi(page, { method: "kanban" });
  const path = `/projects/${key}/statuses`;
  const { item: testing } = await api(page).post<{ item: { id: string; version: number } }>(path, { name: "Testing", category: "in_progress" });
  const longName = "LongUnbrokenStatusName".repeat(2);
  await api(page).post(path, { name: longName, category: "in_progress" });
  const title = "LongUnbrokenTicketTitle".repeat(6);
  await createItemViaApi(page, key, { title, status_id: testing.id });
  const labels = (cols: Locator) => cols.evaluateAll((els) => els.map((el) => el.getAttribute("aria-label")));
  const pair = page.locator(`section[aria-label="Testing"], section[aria-label="${longName}"], section[aria-label="Done"]`);
  const widths = () => pair.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().width)));

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/p/${key}/board`);
  await expect.poll(() => labels(pair)).toEqual(["Testing", longName, "Done"]);
  await expect(column(page, "Testing").getByText(title)).toBeVisible();
  await expect.poll(async () => new Set(await widths()).size).toBe(1);
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => new Set(await widths()).size).toBe(1);

  // Changing category retains the ticket's status and changes the column's group.
  await api(page).patch(`${path}/${testing.id}`, { version: testing.version, category: "done" });
  await page.reload();
  await expect.poll(() => labels(pair)).toEqual([longName, "Done", "Testing"]);
  await expect(column(page, "Testing").getByText(title)).toBeVisible();
});

test("assign and unassign a ticket from its Board card", async ({ page }) => {
  await signIn(page, user);
  const project = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, project.key, { title: "Assign from the board" });
  await page.goto(`/p/${project.key}/board`);

  const card = page.locator('[aria-roledescription="Draggable ticket"]').filter({ hasText: "Assign from the board" });
  const unassigned = card.getByRole("button", { name: "Assignee: Unassigned" });
  const assigned = card.getByRole("button", { name: `Assignee: ${user.name}` });
  await unassigned.press("Enter");
  await page.getByRole("option").getByText(user.name, { exact: true }).click();
  await expect(assigned).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await page.reload();
  await expect(assigned).toBeVisible();
  await assigned.click();
  await page.getByRole("option", { name: "No assignee", exact: true }).click();
  await expect(unassigned).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("journey 4: drag a card across columns and reorder within a column; both survive a reload", async ({ page }) => {
  await signIn(page, user);
  const project = await createProjectViaApi(page, { method: "kanban" });
  const meta = await api(page).get<{ statuses: { id: string; name: string }[] }>(`/projects/${project.key}/items/meta`);
  const todo = meta.statuses.find((s) => s.name === "To do")!.id;
  for (const title of ["Alpha card", "Bravo card", "Charlie card"]) await createItemViaApi(page, project.key, { title, status_id: todo });

  // Wide enough that every 300 px column fits, so the board doesn't scroll sideways mid-drag.
  await page.setViewportSize({ width: 2200, height: 1000 });
  await page.goto(`/p/${project.key}/board`);
  const todoCol = column(page, "To do");
  const progressCol = column(page, "In progress");
  await expect(cardsIn(todoCol)).toHaveCount(3);
  await expect(progressCol.getByText("Drop cards here")).toBeVisible();

  // Across columns: Alpha -> In progress
  const firstMove = page.waitForResponse((r) => r.url().includes("/move") && r.request().method() === "POST");
  await drag(page, cardsIn(todoCol).filter({ hasText: "Alpha card" }), progressCol.getByText("Drop cards here"));
  await expect(cardsIn(progressCol).filter({ hasText: "Alpha card" })).toBeVisible();
  await expect(cardsIn(todoCol)).toHaveCount(2);
  expect((await firstMove).ok()).toBe(true);

  // Within a column: Charlie above Bravo
  await expect.poll(() => titlesIn(todoCol)).toEqual(["Bravo card", "Charlie card"]);
  const moveDone = page.waitForResponse((r) => r.url().includes("/move") && r.request().method() === "POST");
  await drag(page, cardsIn(todoCol).filter({ hasText: "Charlie card" }), cardsIn(todoCol).filter({ hasText: "Bravo card" }), "top");
  expect((await moveDone).ok()).toBe(true);
  await expect.poll(() => titlesIn(todoCol)).toEqual(["Charlie card", "Bravo card"]);

  // Reload: both changes were saved.
  await page.reload();
  await expect(cardsIn(progressCol).filter({ hasText: "Alpha card" })).toBeVisible();
  await expect.poll(() => titlesIn(todoCol)).toEqual(["Charlie card", "Bravo card"]);
});
