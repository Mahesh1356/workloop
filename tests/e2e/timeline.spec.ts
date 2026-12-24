import { test, expect, createUser, signIn, api, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";

let planner: E2EUser;
test.beforeAll(async () => {
  planner = await createUser("member", "planner");
});

const day = (offset: number) => {
  const d = new Date();
  const u = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + offset));
  return u.toISOString().slice(0, 10);
};

test("timeline: bars from dates, group by status, drag to move, draw dates for an undated ticket", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, planner);
  const project = await createProjectViaApi(page, { method: "scrum" });
  const key = project.key;
  const a = await createItemViaApi(page, key, { title: "Plan the launch", start_date: day(1), due_date: day(5) });
  const b = await createItemViaApi(page, key, { title: "Write the release notes", start_date: day(6), due_date: day(9) });
  const c = await createItemViaApi(page, key, { title: "Tidy the backlog" });
  await api(page).post(`/items/${a.id}/links`, { kind: "blocks", target_id: b.id });

  await page.addInitScript((k) => localStorage.setItem(`workloop:timeline:${k}`, JSON.stringify({ groupBy: "none", zoom: "day" })), key);
  await page.goto(`/p/${key}/timeline`);
  await expect(page.getByRole("link", { name: "Timeline" }).first()).toBeVisible();
  const bar = page.getByRole("button", { name: new RegExp(`^${key}-${a.number} Plan the launch`) });
  await expect(bar).toBeVisible();
  await expect(page.getByTestId("dependency")).toHaveCount(1);
  await expect(page.locator('[data-group="__nodates"]')).toContainText("No dates");

  // Drag the bar two days to the right (40px a day at the Days zoom).
  const box = (await bar.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await api(page).get<{ items: { id: string; start_date: string; due_date: string }[] }>(`/projects/${key}/items`)).items.find((i) => i.id === a.id)?.start_date).toBe(day(3));

  // Click on the undated ticket's row to give it dates.
  const row = page.locator(`[data-item="${key}-${c.number}"] .cursor-crosshair`);
  const rb = (await row.boundingBox())!;
  const tl = (await page.getByTestId("timeline").boundingBox())!;
  await page.mouse.click(tl.x + tl.width * 0.6, rb.y + rb.height / 2);
  await expect.poll(async () => (await api(page).get<{ items: { id: string; start_date: string | null }[] }>(`/projects/${key}/items`)).items.find((i) => i.id === c.id)?.start_date).not.toBeNull();

  // Group by status from the Display menu.
  await page.getByRole("button", { name: "Display" }).click();
  await page.getByRole("combobox", { name: "Group by" }).click();
  await page.getByRole("option", { name: "Status" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator('[data-group^="s:"]').first()).toBeVisible();

  // Zoom out to months.
  await page.getByRole("radio", { name: "Months" }).click();
  await expect(bar).toBeVisible();
});
