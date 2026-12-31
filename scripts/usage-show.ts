/**
 * Development only: show what this install has counted and not sent yet (usage_counters),
 * plus today's active people per source. Nothing is sent and nothing is changed.
 *
 *   npm run usage:show            print once
 *   npm run usage:show -- --watch print again every 10 seconds
 *
 * Counts reach the table in two steps: the browser sends every minute (or at once when the
 * tab is hidden), and the server writes about every 30 seconds.
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);

async function show() {
  const { createServiceClient } = await import("../src/lib/server/supabase");
  const db = createServiceClient();
  const [{ data: rows, error }, { data: active }] = await Promise.all([
    db.from("usage_counters").select("day,source,event,detail,count").order("day").order("event").order("detail"),
    db.rpc("usage_active_counts"),
  ]);
  if (error) throw new Error(`usage_counters: ${error.message} (did the migration run?)`);
  const time = new Date().toISOString().slice(11, 19);
  console.log(`\n${time} UTC: ${rows?.length ?? 0} counter rows`);
  for (const r of rows ?? []) {
    console.log(`  ${r.day}  ${r.source.padEnd(10)} ${r.event.padEnd(26)} ${(r.detail || "-").padEnd(18)} ${r.count}`);
  }
  console.log("  active people:", JSON.stringify(active ?? []));
}

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("This script is for development only");
  await show();
  if (process.argv.includes("--watch")) setInterval(() => void show().catch((e) => console.error(e.message)), 10_000);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
