import { existsSync } from "node:fs";
import { test, expect, createUser, signIn, createProjectViaApi, createItemViaApi, watchConsole, api, type E2EUser } from "./fixtures";
import type { Page } from "@playwright/test";

let user: E2EUser;
let key: string;
let docUrl: string;

test.beforeAll(async () => {
  user = await createUser("member", "theme");
});

async function seed(page: Page) {
  const p = await createProjectViaApi(page, { method: "scrum" });
  key = p.key;
  await createItemViaApi(page, key, { title: "Dark mode check", priority: "high", assignee_id: user.id });
  const { space } = await api(page).post<{ space: { id: string } }>("/spaces", { name: `Theme ${Date.now().toString(36)}` });
  const { doc } = await api(page).post<{ doc: { id: string } }>("/docs", { space_id: space.id, title: "Dark page" });
  docUrl = `/docs/${space.id}/${doc.id}`;
}

/** Main screens and an element that shows each one has rendered its content. */
const screens = () => [
  { name: "My work", path: "/my-work", ready: (p: Page) => p.locator("h1").first() },
  { name: "Board", path: `/p/${key}/board`, ready: (p: Page) => p.getByRole("heading", { name: "Board", level: 1 }) },
  { name: "List", path: `/p/${key}/list`, ready: (p: Page) => p.locator("tbody tr").filter({ hasText: "Dark mode check" }) },
  { name: "Backlog", path: `/p/${key}/backlog`, ready: (p: Page) => p.getByRole("heading", { name: "Backlog", level: 1 }) },
  { name: "Ticket", path: `/p/${key}/items/1`, ready: (p: Page) => p.getByRole("textbox", { name: "Title" }) },
  { name: "Inbox", path: "/inbox", ready: (p: Page) => p.getByRole("heading", { name: "Inbox", level: 1 }) },
  { name: "Docs page", path: docUrl, ready: (p: Page) => p.getByRole("textbox", { name: "Page content" }) },
  { name: "Settings", path: "/settings/profile", ready: (p: Page) => p.locator("h1").first() },
];

/** Relative luminance (0 black … 1 white) of an element's computed background colour. */
function luminanceOf(page: Page, selector: string) {
  return page.locator(selector).first().evaluate((el) => {
    const c = getComputedStyle(el).backgroundColor;
    const probe = document.createElement("canvas").getContext("2d")!;
    probe.fillStyle = c; // normalises oklch()/lab() etc. to #rrggbb or rgba()
    const v = probe.fillStyle as string;
    let r = 0, g = 0, b = 0;
    if (v.startsWith("#")) [r, g, b] = [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
    else [r, g, b] = (v.match(/[\d.]+/g) ?? ["0", "0", "0"]).map(Number) as [number, number, number];
    const lin = (x: number) => ((x /= 255) <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  });
}

/**
 * KNOWN BUG (List page): the "Select all" checkbox (a <button role=checkbox>) is rendered inside the column's sort
 * <button> in the table header (src/components/items/list-view.tsx, header cell around the `sortBy` button), so React
 * logs "In HTML, <button> cannot be a descendant of <button>" / "<button> cannot contain a nested <button>".
 * Allowed on the List screen only until fixed; see the fixme test below.
 */
const NESTED_BUTTON = /cannot be a descendant of|cannot contain a nested/;

test("journey 15: switch to dark mode from the user menu; key screens render without errors", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watchConsole(page);
  await signIn(page, user);
  await seed(page);

  await page.getByRole("button", { name: new RegExp(user.name) }).click();
  await page.getByRole("menuitem", { name: "Theme" }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveClass(/\bdark\b/);
  await page.keyboard.press("Escape");

  const unexpected: string[] = [];
  for (const s of screens()) {
    await test.step(s.name, async () => {
      errors.length = 0;
      await page.goto(s.path);
      await expect(page.locator("html")).toHaveClass(/\bdark\b/);
      await expect(s.ready(page)).toBeVisible({ timeout: 20_000 });
      expect(await luminanceOf(page, "body"), `${s.name}: body background should be dark`).toBeLessThan(0.1);
      expect(await luminanceOf(page, "[data-slot=sidebar-inset]"), `${s.name}: main panel should be dark`).toBeLessThan(0.1);
      await page.waitForTimeout(300);
      for (const e of errors) if (!(s.name === "List" && NESTED_BUTTON.test(e))) unexpected.push(`${s.name}: ${e.slice(0, 300)}`);
    });
  }
  expect(unexpected, "console errors").toEqual([]);
});

test("list page renders without console errors", async ({ page }) => {
  const errors = watchConsole(page);
  await signIn(page, user);
  await seed(page);
  await page.goto(`/p/${key}/list`);
  await expect(page.locator("tbody tr").filter({ hasText: "Dark mode check" })).toBeVisible();
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

// --- Accessibility smoke (axe-core, only if it is available in node_modules; nothing is installed for it) ---------

let axePath: string | null = null;
try {
  axePath = require.resolve("axe-core/axe.min.js");
  if (!existsSync(axePath)) axePath = null;
} catch {
  axePath = null;
}

type AxeResult = { id: string; impact: string | null; help: string; nodes: { target: string[] }[] };

async function axe(page: Page): Promise<AxeResult[]> {
  await page.addScriptTag({ path: axePath! });
  return page.evaluate(async () => {
    // @ts-expect-error injected global
    const r = await window.axe.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa"] }, resultTypes: ["violations"] });
    return r.violations.map((v: AxeResult) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 5).map((n) => ({ target: n.target })) }));
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`accessibility smoke (${scheme}): no serious or critical axe violations on main screens`, async ({ page }) => {
    test.skip(!axePath, "axe-core is not installed");
    // Known serious issues are listed in tests/e2e/README.md; run with E2E_A11Y=1 to check them.
    test.fixme(!process.env.E2E_A11Y, "BUG: serious axe violations on main screens (breadcrumb list markup, avatar contrast, nested interactive rows, unnamed editors/inputs) — see README");
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: scheme });
    const report: string[] = [];
    const check = async (name: string) => {
      const serious = (await axe(page)).filter((v) => v.impact === "serious" || v.impact === "critical");
      for (const v of serious) report.push(`${name}: [${v.impact}] ${v.id} — ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
    };

    await page.goto("/sign-in");
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await check("Sign in");

    await signIn(page, user);
    await seed(page);
    await page.evaluate((t) => localStorage.setItem("theme", t), scheme);
    for (const s of screens()) {
      await page.goto(s.path);
      await expect(s.ready(page)).toBeVisible({ timeout: 20_000 });
      await page.waitForTimeout(500); // let skeletons settle
      await check(s.name);
    }
    await test.info().attach(`axe-${scheme}.txt`, { body: report.join("\n") || "no serious issues", contentType: "text/plain" });
    if (report.length) console.log(`axe (${scheme}):\n` + report.join("\n"));
    expect(report, "serious/critical accessibility issues").toEqual([]);
  });
}

test.describe("default theme (WL-149)", () => {
  // The device asks for dark; a new visitor must still get Light.
  test.use({ colorScheme: "dark" });

  test("a new visitor gets Light, with a light browser bar, even when the device is in dark mode", async ({ page }) => {
    await page.goto("/sign-in");
    const html = page.locator("html");
    await expect(html).toHaveClass(/\blight\b/);
    await expect(html).not.toHaveClass(/\bdark\b/);
    await expect(page.locator('meta[name="theme-color"]')).toHaveCount(1);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#f4f4f5");
  });

  test("picking Dark is remembered and turns the browser bar dark", async ({ page }) => {
    await signIn(page, user);
    await page.evaluate(() => localStorage.setItem("theme", "dark"));
    await page.reload();
    await expect(page.locator("html")).toHaveClass(/\bdark\b/);
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", "#09090b");
  });
});
