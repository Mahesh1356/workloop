import { afterEach, describe, expect, it, vi } from "vitest";
import { clientConfig, connectionString, listMigrations, pendingMigrations } from "../../scripts/migrate";
import { compareVersions, isSecurityRelease, parseVersion } from "@/app/api/v1/updates/_lib/semver";
import { fetchLatestRelease } from "@/app/api/v1/updates/_lib/check";
import { featureRequestUrl, supportMailto } from "@/lib/shared/config";

describe("migrate helpers", () => {
  it("lists only migration files, sorted by version", () => {
    const m = listMigrations(["20261222060000_admin.sql", "README.md", "20261222000001_core.sql", "seed.sql", "20261222010000_items.sql"]);
    expect(m.map((x) => x.version)).toEqual(["20261222000001", "20261222010000", "20261222060000"]);
    expect(m[2]).toMatchObject({ name: "admin", file: "20261222060000_admin.sql" });
  });
  it("refuses duplicate versions", () => {
    expect(() => listMigrations(["20261222000001_a.sql", "20261222000001_b.sql"])).toThrow(/share the version/);
  });
  it("finds pending migrations", () => {
    const all = listMigrations(["20261222000001_core.sql", "20261222000002_access.sql", "20261222060000_admin.sql"]);
    expect(pendingMigrations(all, ["20261222000001"]).map((m) => m.version)).toEqual(["20261222000002", "20261222060000"]);
    expect(pendingMigrations(all, all.map((m) => m.version))).toEqual([]);
  });
  it("picks the connection string in order", () => {
    expect(connectionString({ DATABASE_URL: "b", POSTGRES_URL_NON_POOLING: "a" })).toBe("a");
    expect(connectionString({ POSTGRES_URL: "c" })).toBe("c");
    expect(connectionString({ DATABASE_URL: "  " })).toBeNull();
  });
  it("uses TLS for hosted databases and strips sslmode", () => {
    const hosted = clientConfig("postgres://u:p@db.abc.supabase.co:5432/postgres?sslmode=require&supa=base-pooler.x");
    expect(hosted.ssl).toEqual({ rejectUnauthorized: false });
    expect(hosted.connectionString).not.toMatch(/sslmode|supa=/);
    expect(clientConfig("postgresql://postgres:postgres@127.0.0.1:54322/postgres").ssl).toBe(false);
  });
});

describe("update check", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("compares semantic versions", () => {
    expect(compareVersions("1.3.0", "1.2.9")).toBe(1);
    expect(compareVersions("v1.2.0", "1.2.0")).toBe(0);
    expect(compareVersions("1.10.0", "1.9.0")).toBe(1);
    expect(compareVersions("1.0.0-beta.1", "1.0.0")).toBe(-1);
    expect(compareVersions("garbage", "0.0.1")).toBe(-1);
    expect(parseVersion("2.0.1+build")).toMatchObject({ major: 2, minor: 0, patch: 1 });
  });
  it("spots security releases", () => {
    expect(isSecurityRelease("v1.2.1 [security]", "")).toBe(true);
    expect(isSecurityRelease("v1.2.1", "## Security\n- fix")).toBe(true);
    expect(isSecurityRelease("v1.3.0", "New boards")).toBe(false);
  });
  it("treats a 404 (private or missing repo) as no release, quietly", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Not Found", { status: 404 })));
    expect(await fetchLatestRelease("someone/private")).toBeNull();
  });
  it("treats network errors as no release", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("offline"); }));
    expect(await fetchLatestRelease("a/b")).toBeNull();
  });
  it("reads the latest release", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ tag_name: "v1.4.0", name: "1.4.0", body: "## Security\nfix", html_url: "https://github.com/a/b/releases/tag/v1.4.0" })));
    expect(await fetchLatestRelease("a/b")).toEqual({ version: "1.4.0", notes: "## Security\nfix", url: "https://github.com/a/b/releases/tag/v1.4.0", security: true });
  });
});

describe("support links", () => {
  it("builds a prefilled feature-request issue link", () => {
    const u = new URL(featureRequestUrl("Recurring tickets", "Weekly chores", "Workloop 0.1.0"));
    expect(u.pathname).toBe("/Mahesh1356/workloop/issues/new");
    expect(u.searchParams.get("title")).toBe("Recurring tickets");
    expect(u.searchParams.get("labels")).toBe("feature-request");
    expect(u.searchParams.get("body")).toContain("Weekly chores");
  });
  it("builds a mailto link with an encoded subject", () => {
    expect(supportMailto("Hello there")).toMatch(/^mailto:mahesh@seozial\.com\?subject=Hello%20there/);
  });
});
