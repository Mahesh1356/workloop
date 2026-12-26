import { describe, expect, it, vi, afterEach } from "vitest";
import { digestEmail, digestSubject, type DigestItem } from "@/lib/server/email/digest-email";
import { checkUnsubscribeToken, unsubscribeLinks, unsubscribeToken } from "@/lib/server/email/unsubscribe";
import { cronAuthorized, cronToken } from "@/lib/server/cron-token";
import { normalizePrefs, wantsEmail } from "@/lib/shared/notification-prefs";
import { schedulerBase } from "../../scripts/migrate";

const item = (o: Partial<DigestItem>): DigestItem => ({
  id: "n1", kind: "assigned", title: "Fix login", entity_type: "work_item", entity_id: "e1", created_at: "2026-12-25T10:00:00Z",
  actor_name: "Priya", project_key: "WL", item_number: 12, doc_space_id: null, ...o,
});
const links = { page: "https://w.example/unsubscribe?u=1&t=x", oneClick: "https://w.example/api/v1/email/unsubscribe?u=1&t=x" };

describe("notification email", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("says what happened in the subject", () => {
    expect(digestSubject([item({})])).toBe("Priya assigned you WL-12: Fix login");
    expect(digestSubject([item({}), item({ kind: "mentioned" }), item({ kind: "commented" })])).toBe("Priya assigned you WL-12: Fix login, and 2 more");
    expect(digestSubject([item({ kind: "watched_changed" })])).toBe("Priya changed WL-12: Fix login");
    expect(digestSubject([item({ kind: "watched_changed", changes: ["title"] })])).toBe("Priya changed the title of WL-12: Fix login");
    expect(digestSubject([item({ kind: "watched_changed", changes: ["description"] })])).toBe("Priya edited the description of WL-12: Fix login");
  });

  it("doesn't repeat the ticket key that notices already start with", () => {
    const n = item({ kind: "watched_changed", title: "WL-12 Fix login" });
    expect(digestSubject([n])).toBe("Priya changed WL-12: Fix login");
    const m = digestEmail({ to: "a@example.com", name: "Mahesh", items: [n], base: "https://w.example", links });
    expect(m.html).not.toContain("WL-12 WL-12");
    expect(m.html).toContain("Priya changed a ticket you&#39;re watching");
    expect(m.html).toContain("WL-12: Fix login");
    expect(m.text).toContain("Hi Mahesh,");
    expect(m.text).toContain("Open ticket: https://w.example/p/WL/items/12");
  });

  it("links each notice, has a text version, and carries one-click unsubscribe headers", () => {
    const m = digestEmail({ to: "a@example.com", items: [item({}), item({ id: "n2", kind: "mentioned", entity_type: "doc", doc_space_id: "s1", entity_id: "d1", project_key: null, item_number: null, title: "Plan" })], base: "https://w.example", links });
    expect(m.text).toContain("https://w.example/p/WL/items/12");
    expect(m.text).toContain("https://w.example/docs/s1/d1");
    expect(m.text).toContain(links.page);
    expect(m.html).toContain("Unsubscribe");
    expect(m.headers).toMatchObject({
      "List-Unsubscribe": `<${links.oneClick}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      "Auto-Submitted": "auto-generated",
    });
  });

  it("escapes ticket titles in the HTML", () => {
    const m = digestEmail({ to: "a@example.com", items: [item({ title: '<img src=x onerror="1">' })], base: "https://w.example", links });
    expect(m.html).not.toContain("<img src=x");
    expect(m.html).toContain("&lt;img");
  });
});

describe("unsubscribe links and the scheduler key", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("signs each person's link so it can't be changed to someone else", () => {
    vi.stubEnv("WORKLOOP_SECRET", "s".repeat(44));
    const t = unsubscribeToken("u1");
    expect(checkUnsubscribeToken("u1", t)).toBe(true);
    expect(checkUnsubscribeToken("u2", t)).toBe(false);
    expect(checkUnsubscribeToken("u1", "nope")).toBe(false);
    expect(unsubscribeLinks("https://w.example", "u1").page).toBe(`https://w.example/unsubscribe?u=u1&t=${t}`);
  });

  it("accepts CRON_SECRET or the key made from WORKLOOP_SECRET, nothing else", () => {
    const env = { WORKLOOP_SECRET: "s".repeat(44), CRON_SECRET: "cron-secret" };
    expect(cronAuthorized(`Bearer ${cronToken(env.WORKLOOP_SECRET)}`, env)).toBe(true);
    expect(cronAuthorized("Bearer cron-secret", env)).toBe(true);
    expect(cronAuthorized("Bearer nope", env)).toBe(false);
    expect(cronAuthorized(null, env)).toBe(false);
    expect(cronAuthorized("Bearer ", {})).toBe(false);
  });

  it("schedules only for a public address", () => {
    expect(schedulerBase({ VERCEL_PROJECT_PRODUCTION_URL: "workloop-two.vercel.app" })).toBe("https://workloop-two.vercel.app");
    expect(schedulerBase({ APP_URL: "https://work.example.com/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://work.example.com");
    expect(schedulerBase({ APP_URL: "http://localhost:3000" })).toBeNull();
    expect(schedulerBase({})).toBeNull();
  });
});

describe("email choices", () => {
  it("are on by default, and off for everything once unsubscribed", () => {
    expect(normalizePrefs({}).email).toBe(true);
    expect(wantsEmail({}, "assigned")).toBe(true);
    expect(wantsEmail({ email_kinds: { assigned: false } }, "assigned")).toBe(false);
    expect(wantsEmail({ email: false }, "mentioned")).toBe(false);
    expect(wantsEmail({ kinds: { assigned: false } }, "assigned")).toBe(true);
  });

  it("read the same whether stored or already read once (the API's answer)", () => {
    const once = normalizePrefs({ email_kinds: { commented: false } });
    expect(once.emailKinds.commented).toBe(false);
    expect(normalizePrefs(once).emailKinds.commented).toBe(false);
    expect(normalizePrefs(once)).toEqual(once);
  });
});
