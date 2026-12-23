import { describe, expect, it } from "vitest";
describe("migration files", () => {
  it("each records its own version, so the build step doesn't run it a second time", async () => {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const dir = path.join(process.cwd(), "supabase", "migrations");
    const files = fs.readdirSync(dir).filter((f) => /^\d{14}_.*\.sql$/.test(f));
    const all = files.map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
    // A version counts as recorded when an insert into schema_migrations lists it (the first two share one insert).
    const recorded = new Set([...all.matchAll(/insert into public\.schema_migrations \(version\) values ([^;]+);/g)].flatMap((m) => [...m[1]!.matchAll(/'(\d{14})'/g)].map((x) => x[1])));
    const missing = files.filter((f) => !recorded.has(f.slice(0, 14)));
    expect(missing).toEqual([]);
  });
});
