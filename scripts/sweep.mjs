// Visit many screens in light and dark, save screenshots and collect console errors.
// Usage: node scripts/sweep.mjs <outdir> <routes.json>  (WL_COOKIE env for a signed-in session)
import { chromium } from "playwright";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const [outdir, routesFile] = process.argv.slice(2);
mkdirSync(outdir, { recursive: true });
const routes = JSON.parse(readFileSync(routesFile, "utf8"));
const base = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
const cookie = process.env.WL_COOKIE ?? "";
const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const issues = [];
for (const r of routes) {
  for (const mode of r.modes ?? ["light", "dark"]) {
    const mobile = r.mobile === true;
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }, colorScheme: mode, deviceScaleFactor: 1 });
    if (cookie && !r.anon) {
      await ctx.addCookies(cookie.split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), domain: "localhost", path: "/" }; }));
    }
    const page = await ctx.newPage();
    const errs = [];
    page.on("console", (m) => { if (m.type() === "error" || m.type() === "warning") errs.push(`${m.type()}: ${m.text().slice(0, 300)}`); });
    page.on("pageerror", (e) => errs.push(`pageerror: ${String(e).slice(0, 300)}`));
    try {
      await page.goto(base + r.path, { waitUntil: "networkidle", timeout: 60000 });
      await page.waitForTimeout(r.wait ?? 1500);
      if (r.click) { await page.locator(r.click).first().click(); await page.waitForTimeout(700); }
      const file = `${outdir}/${r.name}-${mode}${mobile ? "-phone" : ""}.png`;
      await page.screenshot({ path: file });
    } catch (e) { errs.push(`sweep: ${String(e).slice(0, 200)}`); }
    if (errs.length) issues.push({ route: r.path, mode, errs });
    await ctx.close();
  }
}
writeFileSync(`${outdir}/issues.json`, JSON.stringify(issues, null, 2));
console.log(`done, ${issues.length} pages with console issues`);
await browser.close();
