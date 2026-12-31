import { deflateSync } from "node:zlib";
import { test as base, expect, chromium, type Browser, type BrowserContext, type BrowserContextOptions, type ConsoleMessage, type Page } from "@playwright/test";
import { admin } from "../helpers/users";

export { expect };

export const BASE_URL = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
const DEFAULT_CDP = "http://127.0.0.1:9222";

/** CDP endpoint to use, or null to launch a local browser. CDP_URL wins; otherwise probe the default port. */
async function cdpEndpoint(): Promise<string | null> {
  if (process.env.E2E_LAUNCH === "1") return null;
  if (process.env.CDP_URL) return process.env.CDP_URL;
  try {
    const r = await fetch(`${DEFAULT_CDP}/json/version`, { signal: AbortSignal.timeout(1500) });
    if (r.ok) return DEFAULT_CDP;
  } catch {
    // nothing listening: launch instead
  }
  return null;
}

// --- Users ---------------------------------------------------------------------------------------------------------

export type Role = "owner" | "admin" | "member" | "guest";
export type E2EUser = { id: string; email: string; password: string; name: string; role: Role };

const run = Math.random().toString(36).slice(2, 7);

/**
 * A confirmed user with a profile and workspace role. Does NOT sign in (saves the sign-in rate limit).
 * Gets placeholder recovery codes, since saving codes is required before using the app (WL-74);
 * pass { recoveryCodes: false } to see that prompt.
 */
export async function createUser(role: Role, label: string = role, opts: { recoveryCodes?: boolean } = {}): Promise<E2EUser> {
  const tag = Math.random().toString(36).slice(2, 6);
  const email = `e2e-${label}-${run}-${tag}@test.workloop.dev`.toLowerCase();
  const password = "e2e-password-123";
  const name = `${cap(label)} ${tag}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  const p = await admin.from("profiles").insert({ user_id: data.user.id, email, display_name: name, workspace_role: role });
  if (p.error) throw p.error;
  if (opts.recoveryCodes !== false) {
    const rows = Array.from({ length: 10 }, (_, i) => ({ user_id: data.user.id, code_hash: `e2e-placeholder-${tag}-${i}` }));
    const c = await admin.from("recovery_codes").insert(rows);
    if (c.error) throw c.error;
  }
  return { id: data.user.id, email, password, name, role };
}

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Sign-in (5 per 15 min per IP), two-step (5 per 5 min) and recovery (5 per 15 min) are rate limited; tests sign in a lot. */
export async function clearSignInLimits() {
  await admin.from("rate_limit_hits").delete().like("key", "signin:%");
  await admin.from("rate_limit_hits").delete().like("key", "mfa:%");
  await admin.from("rate_limit_hits").delete().like("key", "recover:%");
}

/** A unique project key, 2–6 uppercase letters. */
export function uniqueKey(prefix = "E") {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let s = prefix;
  while (s.length < 6) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

// --- Page helpers --------------------------------------------------------------------------------------------------

/**
 * Fill the sign-in form. Retries until both values stick: typing before React hydrates the page can be wiped by
 * hydration (seen right after the sign-out redirect).
 */
export async function fillSignInForm(page: Page, email: string, password: string) {
  await page.waitForLoadState("load");
  const e = page.getByLabel("Email");
  const p = page.getByLabel("Password");
  await expect(async () => {
    await e.fill(email);
    await p.fill(password);
    await page.waitForTimeout(150);
    await expect(e).toHaveValue(email, { timeout: 500 });
    await expect(p).toHaveValue(password, { timeout: 500 });
  }).toPass({ timeout: 15_000 });
}

/** Sign in through the real /sign-in page and wait for My work. */
export async function signIn(page: Page, user: Pick<E2EUser, "email" | "password">, opts: { expectPath?: RegExp } = {}) {
  await clearSignInLimits();
  await page.goto("/sign-in");
  await fillSignInForm(page, user.email, user.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(opts.expectPath ?? /\/my-work/, { timeout: 30_000 });
  if (!opts.expectPath) await expect(page.locator("h1").first()).toBeVisible({ timeout: 30_000 });
}

/** Loosely typed JSON from the API (test setup and assertions only). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

/** JSON API calls with the page's cookies (the browser context's session). For test setup only. */
export function api(page: Page) {
  const call = async <T = Json>(method: string, path: string, body?: unknown): Promise<T> => {
    const url = `${BASE_URL}/api/v1${path}`;
    const res = await page.request.fetch(url, { method, data: body === undefined ? undefined : body, headers: body === undefined ? {} : { "content-type": "application/json" } });
    const text = await res.text();
    const json = text ? JSON.parse(text) : null;
    if (!res.ok()) throw new Error(`${method} ${path} -> ${res.status()}: ${text}`);
    return json as T;
  };
  return {
    get: <T = Json>(p: string) => call<T>("GET", p),
    post: <T = Json>(p: string, b: unknown = {}) => call<T>("POST", p, b),
    patch: <T = Json>(p: string, b: unknown = {}) => call<T>("PATCH", p, b),
    put: <T = Json>(p: string, b: unknown = {}) => call<T>("PUT", p, b),
    del: <T = Json>(p: string, b?: unknown) => call<T>("DELETE", p, b),
  };
}

/** Create a Scrum project through the API (as the page's signed-in user). */
export async function createProjectViaApi(page: Page, opts: { key?: string; name?: string; method?: "scrum" | "kanban"; visibility?: "workspace" | "private" } = {}) {
  const key = opts.key ?? uniqueKey();
  const r = await api(page).post<{ project: { id: string; key: string; name: string } }>("/projects", {
    key,
    name: opts.name ?? `Project ${key}`,
    method: opts.method ?? "scrum",
    visibility: opts.visibility ?? "workspace",
  });
  return r.project;
}

export async function createItemViaApi(page: Page, key: string, body: Record<string, unknown>) {
  const r = await api(page).post<{ item: { id: string; number: number; key?: string; title: string; version: number } }>(`/projects/${key}/items`, body);
  return r.item;
}

/** Errors in the browser console that point at a real problem (network noise from dev tooling filtered out). */
export function watchConsole(page: Page) {
  const errors: string[] = [];
  const onMsg = (m: ConsoleMessage) => {
    if (m.type() !== "error") return;
    const t = m.text();
    if (/Download the React DevTools|\[HMR\]|\[Fast Refresh\]|favicon|webpack-hmr|turbopack|ERR_ABORTED|net::ERR_/i.test(t)) return;
    // Failed fetches are reported by the app itself (toasts); 4xx probes like /portal for non-guests are expected.
    if (/Failed to load resource: the server responded with a status of 4\d\d/.test(t)) return;
    errors.push(t);
  };
  page.on("console", onMsg);
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  return errors;
}

// --- Fixtures ------------------------------------------------------------------------------------------------------

/** Keep the once-a-day support note from popping in mid-test (it shifts the layout under drags). */
const HIDE_SUPPORT_BANNER = () => {
  try {
    const d = new Date();
    const today = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    localStorage.setItem("workloop:support-banner", today);
  } catch {
    // storage blocked
  }
};

/** The Next.js dev tools badge sits over the sidebar footer in `next dev`; hide it (errors are caught via the console). */
const HIDE_DEV_OVERLAY = () => {
  const add = () => {
    const st = document.createElement("style");
    st.textContent = "nextjs-portal{display:none!important}";
    document.documentElement.appendChild(st);
  };
  if (document.documentElement) add();
  else document.addEventListener("DOMContentLoaded", add, { once: true });
};

type Fixtures = {
  /** Open another isolated browser context (own cookies), e.g. for a second user. Closed after the test. */
  newContext: (opts?: BrowserContextOptions) => Promise<BrowserContext>;
};

export const test = base.extend<Fixtures, { browser: Browser }>({
  browser: [
    async ({}, provide) => {
      const endpoint = await cdpEndpoint();
      const browser = endpoint ? await chromium.connectOverCDP(endpoint) : await chromium.launch();
      await provide(browser);
      await browser.close();
    },
    { scope: "worker" },
  ],
  context: async ({ context }, provide) => {
    await context.addInitScript(HIDE_SUPPORT_BANNER);
    await context.addInitScript(HIDE_DEV_OVERLAY);
    await provide(context);
  },
  // Our own failure screenshot of the main page (the built-in one can't see pages of a CDP browser reliably).
  page: async ({ page }, provide, testInfo) => {
    await provide(page);
    if (testInfo.status !== testInfo.expectedStatus && !page.isClosed()) {
      await page.screenshot({ path: testInfo.outputPath("failure.png"), fullPage: false }).catch(() => {});
    }
  },
  newContext: async ({ browser, contextOptions, viewport, colorScheme, baseURL, locale, timezoneId }, provide) => {
    const made: BrowserContext[] = [];
    await provide(async (opts = {}) => {
      const ctx = await browser.newContext({ ...contextOptions, viewport, colorScheme, baseURL, locale, timezoneId, ...opts });
      await ctx.addInitScript(HIDE_SUPPORT_BANNER);
      await ctx.addInitScript(HIDE_DEV_OVERLAY);
      made.push(ctx);
      return ctx;
    });
    for (const c of made) await c.close().catch(() => {});
  },
});

/** A small valid PNG (solid colour), generated in memory. */
export function makePng(size = 24, rgb: [number, number, number] = [37, 99, 235]): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf: Buffer) => {
    let c = 0xffffffff;
    for (const b of buf) c = crcTable[(c ^ b) & 0xff]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: size }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: size }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}
