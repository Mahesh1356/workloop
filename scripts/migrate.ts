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
  } finally {
    await client.query("select pg_advisory_unlock($1)", [LOCK_KEY]).catch(() => {});
    await client.end();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((e) => {
    console.error("[migrate]", e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
