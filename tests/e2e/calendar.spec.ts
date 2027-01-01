import { test, expect, createUser, signIn, watchConsole, type E2EUser } from "./fixtures";
import { admin } from "../helpers/users";

// WL-57/WL-58: the Calendar is a month; a day with more than 3 items shows "+N more",
// which opens the whole day beside the cell.
let user: E2EUser;

test.beforeAll(async () => {
  user = await createUser("member", "calendar", { recoveryCodes: true });
  const now = new Date();
  const day = (h: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 15, h)).toISOString();
  const tag = user.id.slice(0, 8);
  const events = [9, 10, 11, 12, 13].map((h, n) => ({
    ical_uid: `e2e-${tag}-${n}@test`,
    external_id: `e2e-${tag}-${n}`,
    kind: "meeting",
    title: `Sync ${n + 1}`,
    description: null,
    starts_at: day(h),
    ends_at: day(h).replace(":00:00.000Z", ":30:00.000Z"),
    all_day: false,
    join_url: "https://meet.google.com/abc-defg-hij",
    video: "meet",
    organizer_email: user.email,
    attendees: [{ email: "guest@example.com", declined: false }],
  }));
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
  const r = await admin.rpc("calendar_apply", { p_user: user.id, p_provider: "google", p_from: from, p_to: to, p_events: events });
  if (r.error) throw new Error(r.error.message);
});

test.afterAll(async () => {
  await admin.rpc("calendar_apply", { p_user: user.id, p_provider: "google", p_from: "2000-01-01T00:00:00Z", p_to: "2100-01-01T00:00:00Z", p_events: [] });
});

test("month view: a busy day shows 3 meetings and +2 more, which lists the whole day", async ({ page }) => {
  const errors = watchConsole(page);
  await page.setViewportSize({ width: 1400, height: 900 });
  await signIn(page, user);
  await page.goto("/calendar");

  const cell = page.getByRole("listitem", { name: /, 5 items$/ });
  await expect(cell).toBeVisible();
  await expect(cell.getByRole("button", { name: /Sync \d/ })).toHaveCount(3);
  await cell.getByRole("button", { name: "+2 more" }).click();

  const panel = page.getByRole("dialog");
  await expect(panel.getByRole("button", { name: /Sync \d/ })).toHaveCount(5);
  await panel.getByRole("button", { name: /Sync 5/ }).click();
  await expect(page).toHaveURL(/[?&]event=/);
  await expect(page.getByRole("dialog").getByText("Sync 5")).toBeVisible();
  expect(errors).toEqual([]);
});
