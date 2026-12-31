/**
 * Development only: send the anonymous usage report now, with the app's real sending code,
 * instead of waiting for the daily scheduler. For a local check against a collector on
 * your machine, set WORKLOOP_USAGE_COLLECTOR_URL=http://localhost:8787/workloop in .env.local.
 *
 *   npm run usage:send-now
 */
import { readFileSync } from "node:fs";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd(), true);
// The app gets its version from next.config at build time; a script has to set it itself.
process.env.NEXT_PUBLIC_WORKLOOP_VERSION ??= (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("This script is for development only");
  const { createServiceClient } = await import("../src/lib/server/supabase");
  const { collectorUrls, sendUsageStats } = await import("../src/lib/server/usage/report");
  console.log("sending to", collectorUrls().report);
  const result = await sendUsageStats({ db: createServiceClient(), force: true });
  console.log("result:", result);
  if (result !== "sent") process.exitCode = 1;
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
