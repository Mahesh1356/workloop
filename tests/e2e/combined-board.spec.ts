import { test, expect, createUser, signIn, createProjectViaApi, createItemViaApi, api, watchConsole, type E2EUser } from "./fixtures";

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "combined");
});

test("WL-26: a combined board shows tickets from two projects; a drop sets each ticket's own status", async ({ page }) => {
  const errors = watchConsole(page);
  await signIn(page, user);
  const a = await createProjectViaApi(page, { method: "scrum", name: "Web shop" });
  const b = await createProjectViaApi(page, { method: "scrum", name: "Phone app" });
  await createItemViaApi(page, a.key, { title: "Checkout button colour" });
  await createItemViaApi(page, b.key, { title: "Push sign-in" });

  // Make it from project A's board: A is picked already; add B.
  await page.goto(`/p/${a.key}/board`);
  await page.getByRole("button", { name: "Combined board" }).click();
  const dialog = page.getByTestId("new-board-dialog");
  await dialog.getByLabel("Name").fill("Both teams");
  await expect(dialog.getByRole("checkbox", { name: "Include Web shop" })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "Include Phone app" }).click();
  await dialog.getByRole("button", { name: "Make board" }).click();
  await expect(page).toHaveURL(/\/boards\/[0-9a-f-]{36}/);
  const boardId = page.url().split("/boards/")[1]!.split(/[?#]/)[0]!;

  const board = page.getByTestId("combined-board");
  const todo = board.getByLabel("To do", { exact: true });
  const doing = board.getByLabel("In progress", { exact: true });
  await expect(todo.getByText("Checkout button colour")).toBeVisible();
  await expect(todo.getByText("Push sign-in")).toBeVisible();
  // Each card names its project and shows its own status.
  const pushCard = page.getByRole("button", { name: new RegExp(`^${b.key}-1 `) });
  await expect(pushCard.getByText("Phone app")).toBeVisible();
  await expect(pushCard.getByRole("button", { name: new RegExp(`^Status of ${b.key}-1: To do`) })).toBeVisible();

  // Pick a status from the card: B's own statuses are listed.
  await pushCard.getByRole("button", { name: new RegExp(`^Status of ${b.key}-1`) }).click();
  await page.getByRole("menuitemradio", { name: "In progress", exact: true }).click();
  await expect(page.getByText(`${b.key}-1 moved to In progress`)).toBeVisible();
  await expect(doing.getByText("Push sign-in")).toBeVisible();

  // Drag A's card into In progress.
  const shopCard = page.getByRole("button", { name: new RegExp(`^${a.key}-1 `) });
  const from = (await shopCard.boundingBox())!;
  const to = (await doing.boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2 + 20, from.y + 30, { steps: 5 });
  await page.mouse.move(to.x + to.width / 2, to.y + to.height - 20, { steps: 15 });
  await expect(page.getByTestId("drop-hint")).toHaveText("→ In progress");
  await page.mouse.up();
  await expect(page.getByText(`${a.key}-1 moved to In progress`)).toBeVisible();
  await expect(doing.getByText("Checkout button colour")).toBeVisible();

  // It's listed under Boards in the left menu with its project icons, and can be starred there.
  const menu = page.getByTestId("sidebar-boards");
  const link = menu.getByRole("link", { name: "Both teams", exact: true });
  await expect(link).toBeVisible();
  await menu.getByRole("button", { name: "Star Both teams" }).click();
  await expect(menu.getByRole("button", { name: "Unstar Both teams" })).toBeVisible();

  // Own columns: one column for everything that isn't done.
  await page.getByRole("button", { name: "Board settings" }).click();
  const settings = page.getByTestId("board-settings");
  await settings.getByRole("tab", { name: "Columns" }).click();
  await settings.getByText("My own columns").click();
  await settings.getByRole("button", { name: "Remove column 1" }).click();
  await expect(settings.getByTestId("unmapped-statuses")).toContainText("To do");
  await settings.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Columns saved")).toBeVisible();
  await expect(board.getByLabel("To do", { exact: true })).toHaveCount(0);
  await expect(board.getByText("Checkout button colour")).toBeVisible();

  // Delete it; the tickets stay.
  await page.getByRole("button", { name: "Board settings" }).click();
  await settings.getByRole("button", { name: "Delete board" }).click();
  await settings.getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText("Board deleted")).toBeVisible();
  const gone = await page.request.get(`/api/v1/boards/${boardId}`);
  expect(gone.status()).toBe(404);
  expect((await api(page).get<{ items: unknown[] }>(`/projects/${a.key}/items`)).items).toHaveLength(1);
  expect(errors).toEqual([]);
});
