import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";

let lead: E2EUser;
let dev: E2EUser;
test.beforeAll(async () => {
  [lead, dev] = await Promise.all([createUser("member", "lead"), createUser("member", "dev")]);
});

const day = (offset: number) => {
  const d = new Date();
  return new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + offset)).toISOString().slice(0, 10);
};

test("workload: capacity, over capacity, drag to reassign, time off", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, lead);
  const project = await createProjectViaApi(page, { method: "scrum" });
  const key = project.key;
  await api(page).post(`/projects/${key}/members`, { user_id: dev.id, role: "member" });
  const sprint = (await api(page).post<{ sprint: { id: string } }>(`/projects/${key}/sprints`, { name: "Sprint A", start_date: day(-2), end_date: day(11) })).sprint.id;
  const big = await createItemViaApi(page, key, { title: "Big feature", story_points: 8, assignee_id: dev.id, sprint_id: sprint });
  await createItemViaApi(page, key, { title: "Small fix", story_points: 3, assignee_id: dev.id, sprint_id: sprint });
  await api(page).put(`/projects/${key}/capacity`, { user_id: dev.id, points: 10, hours: null });

  await page.addInitScript((k) => localStorage.setItem(`workloop:workload:${k}`, JSON.stringify({ unit: "points" })), key);
  await page.goto(`/p/${key}/workload`);
  const devRow = page.locator(`[data-person="${dev.name}"]`);
  await expect(devRow).toBeVisible();
  const cell = devRow.locator(`[data-cell="${dev.id}|${sprint}"]`);
  await expect(cell).toHaveAttribute("data-tone", "over");
  await expect(cell).toContainText("Over by 1");

  // Raise this sprint's capacity from the cell.
  await cell.getByRole("button", { name: "Set capacity" }).click();
  await page.getByLabel("Story points").fill("12");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(cell).toHaveAttribute("data-tone", "near");

  // Drag the big ticket to the lead.
  const leadCell = page.locator(`[data-person="${lead.name}"] [data-cell="${lead.id}|${sprint}"]`);
  await devRow.locator(`[data-chip="${key}-${big.number}"]`).dragTo(leadCell);
  await expect.poll(async () => (await api(page).get<{ items: { id: string; assignee_id: string | null }[] }>(`/projects/${key}/items`)).items.find((i) => i.id === big.id)?.assignee_id).toBe(lead.id);
  await expect(cell).toHaveAttribute("data-tone", "ok");

  // Time off lowers capacity.
  await page.getByRole("button", { name: `More for ${lead.name}` }).click();
  await page.getByRole("menuitem", { name: /Time off/ }).click();
  await page.getByLabel("Away from").fill(day(1));
  await page.getByLabel("Until").fill(day(2));
  await page.getByRole("button", { name: "Add time off" }).click();
  await expect(page.getByRole("dialog").getByText(/Remove time off/).or(page.getByRole("button", { name: /Remove time off/ }))).toHaveCount(1);
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator(`[data-person="${lead.name}"]`)).toContainText("Away");
});
