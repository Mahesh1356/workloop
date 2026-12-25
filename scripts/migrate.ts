/**
 * Runs supabase/migrations/*.sql in order against the database.
 *
 * - Connects with POSTGRES_URL_NON_POOLING (set by the Vercel + Supabase integration),
 *   or DATABASE_URL / POSTGRES_URL.
 * - Takes a Postgres advisory lock so two builds never migrate at the same time.
 * - Runs each pending file inside its own transaction and records it in
 *   public.schema_migrations. If one fails, it rolls back and the build fails,
 *   so the running version keeps working with the unchanged database.
 *
 * Usage: npx tsx scripts/migrate.ts [--dry-run]
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { cronToken } from "../src/lib/server/cron-token";
import { loadEnvConfig } from "@next/env";

// Read .env, .env.local etc. the same way Next.js does (real environment variables win),
// so `npm run db:migrate` works locally with the values in .env.local.
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== "production");

export type Migration = { version: string; name: string; file: string };

const FILE_RE = /^(\d{14})_([a-z0-9_-]+)\.sql$/i;
export const LOCK_KEY = 732_115_004; // any constant; shared by every Workloop build

/** Migration files sorted by their timestamp version; other files are ignored. Duplicate versions are an error. */
export function listMigrations(files: string[]): Migration[] {
  const out: Migration[] = [];
  const seen = new Set<string>();
  for (const f of files) {
    const m = FILE_RE.exec(f);
    if (!m) continue;
    if (seen.has(m[1]!)) throw new Error(`Two migrations share the version ${m[1]}`);
    seen.add(m[1]!);
    out.push({ version: m[1]!, name: m[2]!, file: f });
  }
  return out.sort((a, b) => a.version.localeCompare(b.version));
}

/** Files whose version isn't recorded yet, in order. */
export function pendingMigrations(all: Migration[], applied: Iterable<string>): Migration[] {
  const done = new Set(applied);
  return all.filter((m) => !done.has(m.version));
}

/** The connection string to use, from the usual Vercel / Supabase variable names. */
export function connectionString(env: Record<string, string | undefined>): string | null {
  for (const k of ["POSTGRES_URL_NON_POOLING", "DATABASE_URL", "POSTGRES_URL"]) {
    const v = env[k]?.trim();
    if (v) return v;
  }
  return null;
}

/**
 * pg options for a URL. Local databases connect without TLS; hosted ones use TLS
 * (Supabase's pooler and direct hosts present certificates node doesn't chain by default).
 */
export function clientConfig(url: string): pg.ClientConfig {
  const u = new URL(url);
  const local = ["localhost", "127.0.0.1", "::1", "host.docker.internal"].includes(u.hostname) || u.hostname.endsWith(".local");
  u.searchParams.delete("sslmode");
  u.searchParams.delete("supa");
  return { connectionString: u.toString(), ssl: local ? false : { rejectUnauthorized: false }, application_name: "workloop-migrate" };
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const url = connectionString(process.env);
  if (!url) {
    if (process.env.VERCEL) {
      console.error("[migrate] No database URL. Add the Supabase integration (it sets POSTGRES_URL_NON_POOLING) or set DATABASE_URL.");
      process.exit(1);
    }
    console.warn("[migrate] No POSTGRES_URL_NON_POOLING or DATABASE_URL set; skipping migrations.");
    return;
  }
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "supabase", "migrations");
  const all = listMigrations(readdirSync(dir));
  const client = new pg.Client(clientConfig(url));
  await client.connect();
  try {
    await client.query("select pg_advisory_lock($1)", [LOCK_KEY]);
    const exists = await client.query<{ t: string | null }>("select to_regclass('public.schema_migrations')::text as t");
    const applied = exists.rows[0]?.t
      ? (await client.query<{ version: string }>("select version from public.schema_migrations")).rows.map((r) => r.version)
      : [];
    const pending = pendingMigrations(all, applied);
    if (!pending.length) {
      console.log(`[migrate] Database is up to date (${all.length} migrations).`);
      if (!dryRun) await setupScheduler(client, process.env);
      return;
    }
    console.log(`[migrate] ${pending.length} pending: ${pending.map((m) => m.file).join(", ")}`);
    if (dryRun) return;
    for (const m of pending) {
      const sql = readFileSync(path.join(dir, m.file), "utf8");
      const t0 = Date.now();
      try {
        await client.query("begin");
        await client.query(sql);
        await client.query("insert into public.schema_migrations (version) values ($1) on conflict do nothing", [m.version]);
        await client.query("commit");
        console.log(`[migrate] applied ${m.file} (${Date.now() - t0} ms)`);
      } catch (e) {
        await client.query("rollback").catch(() => {});
        console.error(`[migrate] FAILED ${m.file}: ${(e as Error).message}`);
        console.error("[migrate] Nothing from this file was applied. The build stops here so your running app keeps working.");
        process.exitCode = 1;
        return;
      }
    }
    await setupScheduler(client, process.env);
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

/** The site's public address, as the app works it out (APP_URL, then Vercel's production address). */
export function schedulerBase(env: Record<string, string | undefined>): string | null {
  const v = [env.APP_URL, env.NEXT_PUBLIC_APP_URL, env.VERCEL_PROJECT_PRODUCTION_URL].map((x) => x?.trim()).find(Boolean);
  if (!v) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    // A database in the cloud can't call a computer's localhost.
    if (/^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(u.hostname)) return null;
    return `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

/**
 * Asks the database to call /api/v1/cron/notifications every 2 minutes (Supabase's
 * pg_cron and pg_net), so retries and grouped notification emails go out while nobody
 * is using the app. Runs on every deploy and updates the job in place. Optional: if the
 * extensions aren't available, sending still happens after each change in the app.
 */
export async function setupScheduler(client: pg.Client, env: Record<string, string | undefined>): Promise<void> {
  const base = schedulerBase(env);
  const secret = env.WORKLOOP_SECRET?.trim();
  if (!base || !secret) {
    console.log("[migrate] Notification scheduler skipped (no public site address or WORKLOOP_SECRET).");
    return;
  }
  try {
    await client.query("create extension if not exists pg_net");
    await client.query("create extension if not exists pg_cron");
    await client.query(
      `select cron.schedule($1, '*/2 * * * *',
         format('select net.http_get(url := %L, headers := jsonb_build_object(%L, %L), timeout_milliseconds := 30000)',
                $2::text, 'Authorization', $3::text))`,
      ["workloop-notifications", `${base}/api/v1/cron/notifications`, `Bearer ${cronToken(secret)}`],
    );
    console.log(`[migrate] Notification scheduler: every 2 minutes -> ${base}/api/v1/cron/notifications`);
  } catch (e) {
    console.warn(`[migrate] Couldn't set up the notification scheduler (${(e as Error).message}). Notifications still go out after each change in the app.`);
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((e) => {
    console.error("[migrate]", e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
