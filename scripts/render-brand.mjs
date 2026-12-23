// Renders the PNG app icons from public/brand (see scripts/gen-brand.mjs),
// through a Chromium that exposes CDP (CDP_URL, default http://127.0.0.1:9222).
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "playwright";

const jobs = [
  ["public/brand/workloop-app-icon.svg", "public/icon-192.png", 192],
  ["public/brand/workloop-app-icon.svg", "public/icon-512.png", 512],
  ["public/brand/workloop-maskable.svg", "public/icon-maskable-512.png", 512],
  ["public/brand/workloop-apple.svg", "public/apple-touch-icon.png", 180],
  ["public/brand/workloop-app-icon.svg", "public/favicon-32.png", 32],
  ["public/brand/logo-dark.svg", "public/badge-96.png", 96], // push notification badge (shape only)
];
const browser = await chromium.connectOverCDP(process.env.CDP_URL ?? "http://127.0.0.1:9222");
const context = await browser.newContext({ deviceScaleFactor: 1 });
const page = await context.newPage();
for (const [src, out, size] of jobs) {
  await page.setViewportSize({ width: size, height: size });
  const svg = readFileSync(src, "utf8").replace("<svg ", `<svg width="${size}" height="${size}" `);
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
  writeFileSync(out, await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } }));
  console.log(out);
}
// Then: convert public/favicon-32.png -define icon:auto-resize=32,16 src/app/favicon.ico
await context.close();
await browser.close();
