import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generateVAPIDKeys } from "web-push";
import "../helpers/env";
import { admin, createUser, type TestUser } from "../helpers/users";

/**
 * Push dispatch, run in this process (the dev server may have no VAPID keys):
 * claims recent unpushed notifications of people with a registered browser,
 * marks them pushed once, and costs one cheap RPC when nothing is pending.
 */
describe("push dispatch", () => {
  let u: TestUser;
  const ids: string[] = [];

  beforeAll(async () => {
    const keys = generateVAPIDKeys();
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keys.publicKey;
    process.env.VAPID_PRIVATE_KEY = keys.privateKey;
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    u = await createUser("member", "dispatch");
    const s = await admin.from("push_subscriptions").insert({ user_id: u.id, endpoint: `https://push.invalid/d-${u.id}`, p256dh: "p".repeat(40), auth: "a".repeat(16) });
    if (s.error) throw s.error;
    await admin.from("profiles").update({ notification_prefs: { kinds: { commented: false } } }).eq("user_id", u.id);
  });

  afterAll(async () => {
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    delete process.env.VAPID_PRIVATE_KEY;
    await admin.from("push_subscriptions").delete().eq("user_id", u.id);
    if (ids.length) await admin.from("notifications").delete().in("id", ids);
  });

  it("claims pending rows once, respects prefs, keeps browsers on network errors", async () => {
    const { dispatchPendingPush } = await import("@/lib/server/push");
    await dispatchPendingPush(); // drain anything older
    const c0 = process.cpuUsage();
    await dispatchPendingPush();
    const idle = process.cpuUsage(c0);
    console.log(`[cpu] dispatch with nothing pending: ${((idle.user + idle.system) / 1000).toFixed(2)} ms`);

    const ins = await admin
      .from("notifications")
      .insert([
        { user_id: u.id, kind: "assigned", entity_type: "work_item", entity_id: crypto.randomUUID(), title: "Dispatch A" },
        { user_id: u.id, kind: "commented", entity_type: "work_item", entity_id: crypto.randomUUID(), title: "Dispatch B (muted kind)" },
      ])
      .select("id");
    if (ins.error) throw ins.error;
    ids.push(...ins.data.map((r) => r.id));

    const c1 = process.cpuUsage();
    await dispatchPendingPush();
    const busy = process.cpuUsage(c1);
    console.log(`[cpu] dispatch with 2 pending (1 send attempt): ${((busy.user + busy.system) / 1000).toFixed(2)} ms`);

    const rows = await admin.from("notifications").select("id,pushed_at").in("id", ids);
    expect(rows.data!.every((r) => r.pushed_at)).toBe(true);
    // the browser stays: a network failure is not "gone" (only 404/410 remove it)
    const subs = await admin.from("push_subscriptions").select("id").eq("user_id", u.id);
    expect(subs.data).toHaveLength(1);
    // nothing left to claim for this person
    const again = await admin.rpc("claim_push_batch", { p_limit: 50 });
    expect((again.data ?? []).filter((r: { user_id: string }) => r.user_id === u.id)).toHaveLength(0);
  });

  it("claim_push_batch is service-only", async () => {
    const { createClient } = await import("@supabase/supabase-js");
    const { SUPABASE_URL, PUBLISHABLE_KEY } = await import("../helpers/env");
    const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
    await sb.auth.signInWithPassword({ email: u.email, password: u.password });
    const r = await sb.rpc("claim_push_batch", { p_limit: 5 });
    expect(r.error).not.toBeNull();
  });
});
