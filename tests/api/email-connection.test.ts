import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { admin } from "../helpers/users";
import { user } from "./integrations-fixtures";

/** WL-5 part 1: the workspace's email (SMTP) connection. */
describe("email connection", () => {
  let owner: TestUser, member: TestUser;

  beforeAll(async () => {
    owner = await user("owner", "email-owner");
    member = await user("member", "email-member");
    await admin.from("email_connection").delete().eq("id", true);
  });

  const good = {
    version: 0,
    preset: "other",
    host: "127.0.0.1",
    port: 587,
    username: "workloop",
    password: "secret",
    from_name: "Workloop",
    from_address: "team@example.com",
  };

  it("only workspace admins can see or change it; everyone can see whether it's connected", async () => {
    expect((await member.api.get("/admin/email")).status).toBe(403);
    expect((await member.api.put("/admin/email", good)).status).toBe(403);
    const s = await member.api.get("/email");
    expect(s.status).toBe(200);
    expect(s.body).toEqual({ connected: false, enabled: false, status: null, from_name: null });
    const g = await owner.api.get("/admin/email");
    expect(g.status).toBe(200);
    expect(g.body).toEqual({ connected: false, version: 0 });
  });

  it("refuses ports other than 465 and 587, and bad addresses", async () => {
    const p25 = await owner.api.put("/admin/email", { ...good, port: 25 });
    expect(p25.status).toBe(400);
    const bad = await owner.api.put("/admin/email", { ...good, from_address: "not an address" });
    expect(bad.status).toBe(400);
    const multi = await owner.api.put("/admin/email", { ...good, from_name: "Line\nBcc: x@y.z" });
    expect(multi.status).toBe(400);
  });

  it("saves nothing when the check fails, and says why", async () => {
    // Nothing listens on 127.0.0.1:587 in the test setup, so the login check fails.
    const r = await owner.api.put("/admin/email", good);
    expect(r.status).toBe(400);
    expect(r.body.error.message).toMatch(/reach the mail server|refused|connection/i);
    const g = await owner.api.get("/admin/email");
    expect(g.body.connected).toBe(false);
    const row = await admin.from("email_connection").select("id").maybeSingle();
    expect(row.data).toBeNull();
  });

  it("never sends the password back, and members only see the summary", async () => {
    // Saved directly (as if checked earlier), to look at what the API returns.
    await admin.from("email_connection").insert({ id: true, host: "smtp.example.com", port: 465, username: "u", from_name: "Team", from_address: "team@example.com" });
    await admin.from("email_connection_secrets").insert({ id: true, sealed: "v1.not.a.real.seal" });
    const g = await owner.api.get("/admin/email");
    expect(g.status).toBe(200);
    expect(g.body.connected).toBe(true);
    expect(JSON.stringify(g.body)).not.toContain("not.a.real.seal");
    expect(g.body).not.toHaveProperty("password");
    expect(g.body.has_password).toBe(false); // unreadable seal reads as "enter it again"
    const s = await member.api.get("/email");
    expect(s.body).toEqual({ connected: true, enabled: true, status: "ok", from_name: "Team" });

    const off = await owner.api.patch("/admin/email", { version: g.body.version, enabled: false });
    expect(off.status).toBe(200);
    expect(off.body.enabled).toBe(false);

    const gone = await owner.api.del("/admin/email");
    expect(gone.status).toBe(200);
    expect((await admin.from("email_connection_secrets").select("id").maybeSingle()).data).toBeNull();
  });
});
