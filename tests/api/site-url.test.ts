import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { admin, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

describe("site address", () => {
  let owner: TestUser;
  let member: TestUser;
  let before: string | null = null;
  beforeAll(async () => {
    owner = await user("owner");
    member = await user("member");
    before = ((await admin.from("workspace_settings").select("site_url").eq("id", 1).single()).data?.site_url as string | null) ?? null;
  });
  afterAll(async () => {
    await admin.from("workspace_settings").update({ site_url: before }).eq("id", 1);
  });

  it("is shown to admins only", async () => {
    const me = await owner.api.get("/me");
    expect(me.body.site).toBeTruthy();
    expect(["env", "vercel", "saved", "none"]).toContain(me.body.site.source);
    expect((await member.api.get("/me")).body.site).toBeUndefined();
  });

  it("tells everyone the address to put in links they copy or share", async () => {
    const mine = (await owner.api.get("/me")).body;
    expect((await member.api.get("/me")).body.site_url).toBe(mine.site.url ?? null);
    // Where the address comes from a saved setting (not APP_URL or Vercel), a new one reaches everyone.
    if (mine.site.source === "saved" || mine.site.source === "none") {
      const s = (await owner.api.get("/settings")).body.settings;
      const ok = await owner.api.patch("/settings", { version: s.version, site_url: "https://work.example.org" });
      expect(ok.status).toBe(200);
      expect((await member.api.get("/me")).body.site_url).toBe("https://work.example.org");
      await owner.api.patch("/settings", { version: ok.body.settings.version, site_url: before });
    }
  });

  it("saves only the origin, and refuses what isn't an address", async () => {
    const s = (await owner.api.get("/settings")).body.settings;
    const ok = await owner.api.patch("/settings", { version: s.version, site_url: "https://pm.example.org/projects?x=1" });
    expect(ok.status).toBe(200);
    expect(ok.body.settings.site_url).toBe("https://pm.example.org");
    const bad = await owner.api.patch("/settings", { version: ok.body.settings.version, site_url: "javascript:alert(1)" });
    expect(bad.status).toBe(400);
    const cleared = await owner.api.patch("/settings", { version: ok.body.settings.version, site_url: null });
    expect(cleared.status).toBe(200);
    expect(cleared.body.settings.site_url).toBeNull();
  });

  it("can't be changed by members", async () => {
    const s = (await owner.api.get("/settings")).body.settings;
    expect((await member.api.patch("/settings", { version: s.version, site_url: "https://evil.example" })).status).toBe(403);
  });
});
