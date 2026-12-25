import { beforeAll, describe, expect, it } from "vitest";
import type { TestUser } from "../helpers/users";
import { admin, makeApi } from "../helpers/users";
import { user } from "./integrations-fixtures";
import { unsubscribeToken } from "@/lib/server/email/unsubscribe";

/** WL-5 part 2: notification emails, people's email choices and the unsubscribe link. */
describe("notification emails", () => {
  let owner: TestUser, member: TestUser;
  const anon = makeApi();

  beforeAll(async () => {
    owner = await user("owner", "mail-owner");
    member = await user("member", "mail-member");
  });

  it("each person chooses which notices come by email", async () => {
    const r = await member.api.patch("/notifications/prefs", { email_kinds: { commented: false } });
    expect(r.status).toBe(200);
    expect(r.body.prefs.email).toBe(true);
    expect(r.body.prefs.emailKinds.commented).toBe(false);
    expect(r.body.prefs.emailKinds.assigned).toBe(true);
    // In-app choices are separate.
    expect(r.body.prefs.kinds.commented).toBe(true);
    expect((await member.api.patch("/notifications/prefs", { email_kinds: { nope: true } })).status).toBe(400);
  });

  it("the unsubscribe link works without signing in, only with a real signature", async () => {
    const bad = await anon.post(`/email/unsubscribe?u=${member.id}&t=${"x".repeat(43)}`, {});
    expect(bad.status).toBe(400);
    // Another person's signature doesn't work for this person.
    const other = await anon.post(`/email/unsubscribe?u=${member.id}&t=${unsubscribeToken(owner.id)}`, {});
    expect(other.status).toBe(400);
    const ok = await anon.post(`/email/unsubscribe?u=${member.id}&t=${unsubscribeToken(member.id)}`, {});
    expect(ok.status).toBe(200);
    const after = await member.api.get("/notifications/prefs");
    expect(after.body.prefs.email).toBe(false);
    // Turning emails back on from Settings → Notifications.
    const back = await member.api.patch("/notifications/prefs", { email: true });
    expect(back.body.prefs.email).toBe(true);
    // The owner's choices didn't change.
    expect((await owner.api.get("/notifications/prefs")).body.prefs.email).toBe(true);
  });

  it("groups waiting notices into one email, leaves out read ones, and waits while email is off", async () => {
    await admin.from("email_connection").delete().eq("id", true);
    await admin.from("email_connection").insert({
      preset: "other", host: "smtp.example.com", port: 587, username: "u", from_name: "Workloop", from_address: "team@example.com",
      created_at: new Date(Date.now() - 3600_000).toISOString(),
    });
    await admin.from("email_digests").delete().eq("user_id", owner.id);
    const old = new Date(Date.now() - 6 * 60_000).toISOString();
    const n = (kind: string, read = false) => ({
      user_id: owner.id, kind, entity_type: "work_item", entity_id: owner.id, title: `T ${kind}`, created_at: old,
      read_at: read ? new Date().toISOString() : null,
    });
    await admin.from("notifications").insert([n("assigned"), n("mentioned"), n("commented", true)]);

    // Off: nothing is built.
    await admin.from("email_connection").update({ enabled: false }).eq("id", true);
    await admin.rpc("email_digest_build", {});
    expect((await admin.from("email_digests").select("id").eq("user_id", owner.id)).data).toHaveLength(0);

    await admin.from("email_connection").update({ enabled: true }).eq("id", true);
    await admin.rpc("email_digest_build", {});
    const { data } = await admin.from("email_digests").select("notification_ids,status").eq("user_id", owner.id);
    expect(data).toHaveLength(1);
    expect(data![0]!.notification_ids).toHaveLength(2);
    expect(data![0]!.status).toBe("pending");
    // A second run within 5 minutes doesn't make another email.
    await admin.rpc("email_digest_build", {});
    expect((await admin.from("email_digests").select("id").eq("user_id", owner.id)).data).toHaveLength(1);

    await admin.from("email_digests").delete().eq("user_id", owner.id);
    await admin.from("email_connection").delete().eq("id", true);
  });
});
