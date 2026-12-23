// Board screenshots for the README (docs/images/board-*.png). Needs `npm run dev`, a Chromium on CDP :9222 and WL_COOKIE from scripts/dev-cookie.mjs.
import { chromium } from "playwright";
const cookie = process.env.WL_COOKIE;
const KEEP_P = ["APP", "WEB", "PLAT", "OPS"];
const KEEP_S = ["Engineering", "Product", "Leadership"];
const b = await chromium.connectOverCDP("http://127.0.0.1:9222");
for (const dark of [false, true]) {
  const c = await b.newContext({ viewport: { width: 1440, height: 860 }, colorScheme: dark ? "dark" : "light", deviceScaleFactor: 2 });
  await c.addCookies(cookie.split(/;\s*/).filter(Boolean).map((x) => { const i = x.indexOf("="); return { name: x.slice(0, i), value: x.slice(i + 1), domain: "localhost", path: "/" }; }));
  // Keep the sidebar to a few demo projects and spaces (the dev database is full of test data).
  await c.route(/\/api\/v1\/(projects|spaces)(\?.*)?$/, async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const res = await route.fetch();
    const j = await res.json();
    if (Array.isArray(j.projects)) j.projects = j.projects.filter((p) => KEEP_P.includes(p.key));
    if (Array.isArray(j.spaces)) { const seen = new Set(); j.spaces = j.spaces.filter((s) => KEEP_S.includes(s.name) && !seen.has(s.name) && seen.add(s.name)); }
    await route.fulfill({ response: res, json: j });
  });
  await c.route(/\/api\/v1\/me$/, async (route) => {
    const res = await route.fetch(); const j = await res.json();
    j.workspace = { ...j.workspace, name: "Acme Labs", logo_path: null }; j.unreadNotifications = 3;
    await route.fulfill({ response: res, json: j });
  });
  const p = await c.newPage();
  await p.addInitScript(() => {
    const d = new Date();
    localStorage.setItem("workloop:support-banner", `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    document.addEventListener("DOMContentLoaded", () => {
      const st = document.createElement("style");
      st.textContent = "nextjs-portal{display:none!important}";
      document.head.appendChild(st);
    });
  });
  await p.goto("http://localhost:3000/p/PLAT/board", { waitUntil: "networkidle" });
  await p.waitForTimeout(2500);
  await p.screenshot({ path: `docs/images/board-${dark ? "dark" : "light"}.png` });
  await c.close();
}
await b.close();
