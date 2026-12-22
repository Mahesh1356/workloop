// Take screenshots of local pages through a Chromium that exposes CDP on :9222.
// Usage: node scripts/screenshot.mjs <path> [out.png] [--width=1440] [--height=900] [--dark] [--cookie="name=value; ..."]
// Example: node scripts/screenshot.mjs /my-work /tmp/shots/my-work.png --width=375 --cookie="$(cat /tmp/cookie.txt)"
import { chromium } from "playwright";

const args = process.argv.slice(2);
const path = args.find((a) => !a.startsWith("--")) ?? "/";
const out = args.filter((a) => !a.startsWith("--"))[1] ?? `/tmp/shot-${Date.now()}.png`;
const opt = (n, d) => (args.find((a) => a.startsWith(`--${n}=`))?.split("=").slice(1).join("=") ?? d);
const width = Number(opt("width", 1440));
const height = Number(opt("height", 900));
const dark = args.includes("--dark");
const full = args.includes("--full");
const base = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
const cookie = opt("cookie", process.env.WL_COOKIE ?? "");

const browser = await chromium.connectOverCDP(process.env.CDP_URL ?? "http://127.0.0.1:9222");
const context = await browser.newContext({ viewport: { width, height }, colorScheme: dark ? "dark" : "light", deviceScaleFactor: 1 });
if (cookie) {
  await context.addCookies(
    cookie.split(/;\s*/).filter(Boolean).map((c) => {
      const i = c.indexOf("=");
      return { name: c.slice(0, i), value: c.slice(i + 1), domain: "localhost", path: "/" };
    }),
  );
}
const page = await context.newPage();
await page.goto(base + path, { waitUntil: "networkidle", timeout: 60000 });
await page.waitForTimeout(Number(opt("wait", 800)));
await page.screenshot({ path: out, fullPage: full });
console.log(out);
await context.close();
await browser.close();
