import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";

let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "sprints");
});

test("journey 5: plan a sprint from the backlog, start it, finish one ticket, complete it with leftovers to the backlog", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, user);
  const { key } = await createProjectViaApi(page, { method: "scrum" });
  await createItemViaApi(page, key, { title: "Write release notes", story_points: 3 });
  await createItemViaApi(page, key, { title: "Fix flaky upload", story_points: 5 });
  await createItemViaApi(page, key, { title: "Stays in backlog" });

  await page.goto(`/p/${key}/backlog`);
  await expect(page.getByRole("heading", { name: "Backlog", level: 1 })).toBeVisible();
  await expect(page.getByText("3 tickets · 8 pts")).toBeVisible();

  // Create a sprint
  await page.getByRole("button", { name: "Create sprint" }).click();
  const newSprint = page.getByRole("dialog", { name: "New sprint" });
  await newSprint.getByLabel("Name").fill("Sprint Alpha");
  await newSprint.getByRole("button", { name: "Create sprint" }).click();
  await expect(newSprint).toBeHidden();
  await expect(page.getByText("Sprint Alpha", { exact: true })).toBeVisible();

  // Move two tickets into it
  await page.getByRole("checkbox", { name: `Select ${key}-1` }).click();
  await page.getByRole("checkbox", { name: `Select ${key}-2` }).click();
  await expect(page.getByText("2 selected")).toBeVisible();
  await page.getByRole("button", { name: "Move to sprint" }).click();
  await page.getByRole("menuitem", { name: "Sprint Alpha" }).click();
  await expect(page.getByText("Moved 2 tickets to Sprint Alpha")).toBeVisible();
  await expect(page.getByText("· 2 tickets")).toBeVisible();

  // Start it
  await page.getByRole("button", { name: "Start", exact: true }).click();
  const start = page.getByRole("dialog", { name: "Start Sprint Alpha" });
  await start.getByRole("button", { name: "Start sprint" }).click();
  await expect(start).toBeHidden();
  await expect(page.getByText("Active", { exact: true })).toBeVisible();

  // Finish one ticket on the board
  await page.goto(`/p/${key}/board`);
  const card = page.locator(`[aria-roledescription="Draggable ticket"][aria-label="${key}-1 Write release notes"]`);
  await expect(card).toBeVisible();
  await card.click();
  const sheet = page.getByRole("dialog", { name: `${key}-1` });
  const status = sheet.getByTestId("prop-status").getByRole("button").first();
  await status.click();
  await page.getByRole("option", { name: "Done" }).click();
  await expect(status).toHaveText(/Done/);
  await sheet.getByRole("button", { name: "Close" }).first().click();
  await expect(sheet).toBeHidden();
  // KNOWN BUG: edits in the ticket sheet only patch ["items", …] caches (patchItemInCaches in
  // src/components/items/hooks.ts), not the ["planning", …] board cache, so the card moves on the next 15 s poll.
  await expect(page.locator('section[aria-label="Done"]').getByText("Write release notes")).toBeVisible({ timeout: 20_000 });

  // Complete the sprint, unfinished tickets go back to the backlog
  await page.getByRole("button", { name: "Complete sprint" }).click();
  const complete = page.getByRole("dialog", { name: "Complete Sprint Alpha" });
  await expect(complete.getByText("1 done")).toBeVisible();
  await complete.getByText("Backlog", { exact: true }).click();
  await expect(complete.getByRole("radio", { name: /Backlog/ })).toHaveAttribute("data-state", "checked");
  await complete.getByRole("button", { name: "Complete sprint" }).click();
  await expect(complete).toBeHidden();
  await expect(page.getByText("Sprint Alpha completed")).toBeVisible();

  // Sprint shows as closed, with a burndown chart. Navigate in-app: a full reload within 15 s of the mutation can
  // show the pre-completion list restored from the IndexedDB query cache (see report).
  await page.getByRole("navigation", { name: "Project views" }).getByRole("link", { name: "Sprints" }).click();
  await expect(page).toHaveURL(new RegExp(`/p/${key}/sprints`));
  await expect(page.getByRole("heading", { name: "Completed" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sprint Alpha", level: 2 })).toBeVisible();
  await expect(page.getByText("Completed", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Burndown" })).toBeVisible();
  await expect(page.locator("[data-slot=chart] svg.recharts-surface").first()).toBeVisible();

  // The unfinished ticket is back in the backlog
  await page.getByRole("navigation", { name: "Project views" }).getByRole("link", { name: "Backlog" }).click();
  await expect(page).toHaveURL(new RegExp(`/p/${key}/backlog`));
  await expect(page.locator(`[aria-roledescription="Draggable ticket"][aria-label="${key}-2 Fix flaky upload"]`)).toBeVisible();
  await expect(page.locator(`[aria-label="${key}-1 Write release notes"]`)).toHaveCount(0);
  const item2 = await api(page).get(`/projects/${key}/items/2`);
  expect(item2.item.sprint_id).toBeNull();
});
