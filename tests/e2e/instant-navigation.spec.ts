import type { Page } from "@playwright/test";
import { test, expect, createUser, signIn, createProjectViaApi, createItemViaApi, type E2EUser } from "./fixtures";

/**
 * Instant page switches: a click shows the new page's shimmer at once, even while the server is
 * slow, instead of keeping the old page on screen until the server answers.
 *
 * The tests hold back the server's answers (page data and API calls) with a gate, click, check
 * what's on screen straight away, then open the gate and check that the real page arrives.
 */

let user: E2EUser;
test.beforeAll(async () => {
  user = await createUser("admin", "instant");
});

/** Hold every page-data (RSC) request, and API calls if asked, until `open()` is called. */
async function slowServer(page: Page, opts: { api?: boolean } = {}) {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  await page.route("**/*", async (route) => {
    const r = route.request();
    const isRsc = r.headers()["rsc"] === "1" || r.url().includes("_rsc=");
    const isApi = r.url().includes("/api/v1/");
    if (isRsc || (opts.api && isApi)) await gate;
    await route.continue().catch(() => {});
  });
  return {
    open: async () => {
      release();
      await page.unroute("**/*");
    },
  };
}

test("a project tab switches at once and shows the new view's shimmer while the server is slow", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, user);
  const p = await createProjectViaApi(page, { method: "kanban" });
  await createItemViaApi(page, p.key, { title: "Shimmer check ticket" });
  await page.goto(`/p/${p.key}/board`);
  await expect(page.getByText("Shimmer check ticket").first()).toBeVisible();

  const server = await slowServer(page, { api: true });
  const tabs = page.getByRole("navigation", { name: "Project views" });
  const started = Date.now();
  await tabs.getByRole("link", { name: "List" }).click();

  // Straight away: the List placeholder replaces the board, and the List tab is the current one.
  // If the List was already loaded ahead (prefetched), it switches at once with no placeholder,
  // which is just as good (WL-50).
  const pending = page.locator("[data-nav-pending]");
  const placeholder = await pending.waitFor({ state: "visible", timeout: 2_000 }).then(() => true, () => false);
  expect(Date.now() - started).toBeLessThan(2_500);
  if (placeholder) {
    await expect(pending).toHaveAttribute("data-nav-pending", `/p/${p.key}/list`);
    await expect(pending.getByRole("status", { name: "Loading" }).first()).toBeVisible();
    await expect(page.getByText("Shimmer check ticket")).toBeHidden();
  } else {
    await expect(page).toHaveURL(new RegExp(`/p/${p.key}/list`));
  }
  await expect(tabs.getByRole("link", { name: "List" })).toHaveAttribute("aria-current", "page");
  // The project header stays; only the view below it is a placeholder.
  await expect(tabs).toBeVisible();

  // The server answers: the real List arrives and the placeholder goes.
  await server.open();
  await expect(page).toHaveURL(new RegExp(`/p/${p.key}/list`));
  await expect(page.locator("tr", { hasText: "Shimmer check ticket" })).toBeVisible({ timeout: 20_000 });
  await expect(pending).toHaveCount(0);
});

test("leaving a project for Settings switches at once with a settings-shaped shimmer", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, user);
  const p = await createProjectViaApi(page, { method: "kanban" });
  await page.goto(`/p/${p.key}/board`);
  await expect(page.getByRole("navigation", { name: "Project views" })).toBeVisible();

  let server = await slowServer(page, { api: true });
  await page.locator('[data-sidebar="sidebar"]').getByRole("link", { name: "Settings", exact: true }).click();
  const pending = page.locator("[data-nav-pending]");
  await expect(pending).toHaveAttribute("data-nav-pending", "/settings", { timeout: 2_000 });
  // The project frame is gone at once; a settings-shaped placeholder shows instead.
  await expect(page.getByRole("navigation", { name: "Project views" })).toBeHidden();
  await server.open();
  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { name: "General" })).toBeVisible({ timeout: 20_000 });
  await expect(pending).toHaveCount(0);

  // Inside Settings, its own menu stays and only the page swaps.
  server = await slowServer(page, { api: true });
  await page.getByRole("navigation", { name: "Settings" }).first().getByRole("link", { name: "People" }).click();
  // Either the page was prefetched and lands at once, or its placeholder shows: never the old page.
  await expect(page.getByRole("navigation", { name: "Settings" }).first().getByRole("link", { name: "People" })).toHaveAttribute("aria-current", "page", { timeout: 2_000 });
  await expect(page.getByRole("heading", { name: "General" })).toBeHidden({ timeout: 2_000 });
  await expect(page.getByRole("navigation", { name: "Settings" }).first()).toBeVisible();
  await server.open();
  await expect(page).toHaveURL(/\/settings\/people$/);
  await expect(pending).toHaveCount(0, { timeout: 20_000 });
});

test("a ticket's side panel and a settings tab open without waiting for the server", async ({ page }) => {
  test.setTimeout(120_000);
  await signIn(page, user);
  const p = await createProjectViaApi(page, { method: "kanban" });
  const item = await createItemViaApi(page, p.key, { title: "Open me quickly" });
  const itemKey = `${p.key}-${item.number}`;
  await page.goto(`/p/${p.key}/list`);
  const row = page.locator("tr", { hasText: "Open me quickly" });
  await expect(row).toBeVisible();

  // Ticket panel: opens at once with a shimmer while the ticket loads (no page request needed).
  let server = await slowServer(page, { api: true });
  await row.getByText("Open me quickly").click();
  await expect(page).toHaveURL(new RegExp(`item=${itemKey}`), { timeout: 2_000 });
  const sheet = page.getByRole("dialog", { name: itemKey });
  await expect(sheet).toBeVisible({ timeout: 2_000 });
  await expect(sheet.getByRole("status", { name: "Loading ticket" })).toBeVisible();
  await server.open();
  await expect(sheet.getByRole("textbox", { name: "Title" })).toHaveValue("Open me quickly", { timeout: 20_000 });
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page).not.toHaveURL(/item=/);

  // Project settings tabs: switch at once, even with page requests held back.
  await page.goto(`/p/${p.key}/settings`);
  await expect(page.getByRole("heading", { name: "Project settings" })).toBeVisible();
  server = await slowServer(page);
  await page.getByRole("tab", { name: "Members" }).click();
  await expect(page.getByRole("tab", { name: "Members" })).toHaveAttribute("aria-selected", "true", { timeout: 2_000 });
  await expect(page).toHaveURL(/\?tab=members/, { timeout: 2_000 });
  await server.open();
});

test("shimmer moves, and stays still for people who turn motion off", async ({ page, newContext }) => {
  await signIn(page, user);
  await page.goto("/my-work");
  await page.evaluate(() => {
    const el = document.createElement("div");
    el.className = "skeleton";
    el.id = "probe-skeleton";
    el.style.cssText = "width:200px;height:20px";
    document.body.appendChild(el);
  });
  const anim = await page.locator("#probe-skeleton").evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe("skeleton-shimmer");

  const ctx = await newContext({ reducedMotion: "reduce" });
  const still = await ctx.newPage();
  await signIn(still, user);
  await still.evaluate(() => {
    const el = document.createElement("div");
    el.className = "skeleton";
    el.id = "probe-skeleton";
    document.body.appendChild(el);
  });
  const s = await still.locator("#probe-skeleton").evaluate((el) => ({ a: getComputedStyle(el).animationName, img: getComputedStyle(el).backgroundImage }));
  expect(s.a).toBe("none");
  expect(s.img).toBe("none");
});
