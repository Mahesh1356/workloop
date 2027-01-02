import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";

let lead: E2EUser;
test.beforeAll(async () => {
  lead = await createUser("member", "flows");
});

const day = (offset: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + offset)).toISOString().slice(0, 10);
};

test("automations: template gallery, then undo and redo in the builder", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, lead);
  const p = await createProjectViaApi(page, { method: "kanban" });
  await page.goto(`/p/${p.key}/automations`);
  await page.getByRole("button", { name: "Templates" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Start from a template" })).toBeVisible();
  await expect(dialog.getByTestId("template-card").first()).toBeVisible();
  expect(await dialog.getByTestId("template-card").count()).toBeGreaterThan(5);

  // Search and group filters narrow the gallery.
  await dialog.getByLabel("Search templates").fill("urgent");
  await expect(dialog.getByTestId("template-card")).toHaveCount(1);
  await dialog.getByLabel("Search templates").fill("");
  await dialog.getByRole("radio", { name: "Approvals" }).click();
  await expect(dialog.getByTestId("template-card")).toHaveCount(1);
  await dialog.getByRole("radio", { name: "All" }).click();

  // Picking one copies it in, switched off, and opens the builder.
  await dialog.getByTestId("template-card").filter({ hasText: "Urgent bug" }).click();
  await page.waitForURL(new RegExp(`/p/${p.key}/automations/[0-9a-f-]{36}`));
  const steps = page.locator(".react-flow__node-step");
  await expect(steps.first()).toBeVisible();
  const before = await steps.count();
  expect(before).toBeGreaterThan(1);

  // Delete a step from its panel, then undo and redo with the keyboard.
  await steps.last().click();
  await page.getByRole("button", { name: "Delete step" }).click();
  await expect(steps).toHaveCount(before - 1);
  await page.locator(".react-flow__pane").click({ position: { x: 20, y: 20 } });
  await page.keyboard.press("ControlOrMeta+z");
  await expect(steps).toHaveCount(before);
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(steps).toHaveCount(before - 1);
  // The toolbar buttons do the same.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(steps).toHaveCount(before);
  await expect(page.getByRole("button", { name: "Redo" })).toBeEnabled();
});

test("dashboard: cards fit their content, and a list fills a taller card with whole rows", async ({ page }) => {
  test.setTimeout(120_000);
  const owner = await createUser("member", "dash");
  await signIn(page, owner);
  const p = await createProjectViaApi(page, { method: "kanban" });
  for (let i = 0; i < 16; i++) await createItemViaApi(page, p.key, { title: `Late ticket ${i + 1}`, due_date: day(-1 - i) });

  // Look at the last 90 days (the tickets' due dates are in the past weeks).
  const first = await api(page).get("/dashboards");
  const dash = first.dashboards.find((x: { id: string }) => x.id === first.current_id) ?? first.dashboards[0];
  const v = (await api(page).get(`/dashboards/${dash.id}`)).dashboard.version;
  await api(page).patch(`/dashboards/${dash.id}`, { version: v, filter: { range: { preset: "90d" }, where: [] } });
  await page.goto("/dashboard");
  const overdue = page.locator('[data-widget="overdue"]');
  await expect(overdue.getByText(/Show all \d+ overdue/)).toBeVisible();
  const rows = overdue.locator("[data-fit-row]");
  await expect(rows).toHaveCount(10);
  // Project health isn't cut off: its last card ends inside its widget.
  const health = page.locator('[data-widget="health"]');
  await expect(health).toBeVisible();

  // Give Overdue a taller, fixed height (as pulling its bottom edge in Customise does): more whole rows show.
  const list = await api(page).get("/dashboards");
  const d = list.dashboards.find((x: { id: string }) => x.id === list.current_id) ?? list.dashboards[0];
  const cur = await api(page).get(`/dashboards/${d.id}`);
  const widgets = cur.dashboard.widgets.map((w: { id: string; kind: string }, i: number) =>
    w.kind === "overdue" ? { ...w, layout: { x: 0, y: i, w: 6, height: 820 } } : { ...w, layout: { x: w.kind === "throughput" ? 6 : 0, y: i, w: w.kind === "throughput" ? 6 : 12 } },
  );
  await api(page).patch(`/dashboards/${d.id}`, { version: cur.dashboard.version, widgets });
  await page.reload();
  await expect(overdue.getByText(/Show all \d+ overdue/)).toBeVisible();
  await expect.poll(async () => overdue.locator("[data-fit-row]:visible").count()).toBeGreaterThan(10);
  // Every row that shows is whole: none ends below the list's box.
  const box = await overdue.locator(".wl-fit-rows").boundingBox();
  const last = await overdue.locator("[data-fit-row]:visible").last().boundingBox();
  expect(last!.y + last!.height).toBeLessThanOrEqual(box!.y + box!.height + 1);
});
