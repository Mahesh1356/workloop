import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { build, checkUrl, describe as describeEvent, urlHint, webhookBody, type EventPayload } from "@/lib/server/notify/format";
import { isPrivateAddress, signWebhook } from "@/lib/server/notify/send";
import { seal, unseal } from "@/lib/server/seal";

const APP = "https://work.example.com";
const created: EventPayload = {
  event: "ticket.created",
  actor: "Ana",
  project: { key: "WL", name: "Web" },
  ticket: { key: "WL-12", title: "Fix <login> & signup", status: "To do", assignee: "Ben", path: "/p/WL/items/12" },
};

describe("webhook address checks", () => {
  it("accepts each app's official address shape", () => {
    expect(checkUrl("slack", "https://hooks.slack.com/services/T000/B000/XXXX").ok).toBe(true);
    expect(checkUrl("discord", "https://discord.com/api/webhooks/123456/abc-DEF_1").ok).toBe(true);
    expect(checkUrl("google_chat", "https://chat.googleapis.com/v1/spaces/AAA/messages?key=k&token=t").ok).toBe(true);
    expect(checkUrl("teams", "https://prod-01.westus.logic.azure.com:443/workflows/abc/triggers/manual/paths/invoke?sig=x").ok).toBe(true);
    expect(checkUrl("teams", "https://default1.ab.environment.api.powerplatform.com/powerautomate/automations/direct/workflows/x").ok).toBe(true);
    expect(checkUrl("webhook", "https://example.com/hook").ok).toBe(true);
  });
  it("refuses wrong hosts, plain http and user names", () => {
    expect(checkUrl("slack", "https://evil.example.com/services/T/B/X").ok).toBe(false);
    expect(checkUrl("discord", "https://discord.com/channels/1/2").ok).toBe(false);
    expect(checkUrl("google_chat", "https://chat.googleapis.com/v1/spaces/AAA/messages").ok).toBe(false);
    expect(checkUrl("teams", "https://example.com/workflows").ok).toBe(false);
    expect(checkUrl("webhook", "http://example.com/hook").ok).toBe(false);
    expect(checkUrl("webhook", "https://user:pw@example.com/hook").ok).toBe(false);
    expect(checkUrl("webhook", "not a url").ok).toBe(false);
  });
  it("shows a hint without the secret part", () => {
    const r = checkUrl("slack", "https://hooks.slack.com/services/T000/B000/SECRETTOKEN1234");
    expect(r.ok && urlHint(r.url)).toBe("hooks.slack.com/…1234");
  });
});

describe("message bodies match each app's documented format", () => {
  const m = describeEvent(created, APP);
  it("describes the event in plain words with an absolute link", () => {
    expect(m.title).toBe("WL-12 Fix <login> & signup");
    expect(m.body).toBe("Ana created a ticket in Web. Assigned to Ben.");
    expect(m.url).toBe("https://work.example.com/p/WL/items/12");
  });
  it("Slack: text plus a mrkdwn section, with &, < and > escaped", () => {
    const b = JSON.parse(build("slack", m).body);
    expect(b.text).toBe("<https://work.example.com/p/WL/items/12|WL-12 Fix &lt;login&gt; &amp; signup>\nAna created a ticket in Web. Assigned to Ben.");
    expect(b.blocks[0]).toEqual({ type: "section", text: { type: "mrkdwn", text: b.text } });
  });
  it("Teams: a message with one Adaptive Card attachment", () => {
    const b = JSON.parse(build("teams", m).body);
    expect(b.type).toBe("message");
    expect(b.attachments[0].contentType).toBe("application/vnd.microsoft.card.adaptive");
    expect(b.attachments[0].content.type).toBe("AdaptiveCard");
    expect(b.attachments[0].content.body[0]).toMatchObject({ type: "TextBlock", text: m.title });
    expect(b.attachments[0].content.actions[0]).toMatchObject({ type: "Action.OpenUrl", url: m.url });
  });
  it("Discord: one embed, no pings, within the documented limits", () => {
    const long = describeEvent({ ...created, ticket: { ...created.ticket!, title: "x".repeat(400) } }, APP);
    const b = JSON.parse(build("discord", long).body);
    expect(b.allowed_mentions).toEqual({ parse: [] });
    expect(b.embeds).toHaveLength(1);
    expect(b.embeds[0].title.length).toBeLessThanOrEqual(256);
    expect(b.embeds[0].url).toBe(m.url);
  });
  it("Google Chat: text with a per-ticket thread key and the fallback reply option", () => {
    const b = build("google_chat", m);
    expect(b.contentType).toBe("application/json; charset=UTF-8");
    expect(JSON.parse(b.body).thread).toEqual({ threadKey: "workloop-WL-12" });
    expect(b.query).toEqual({ messageReplyOption: "REPLY_MESSAGE_FALLBACK_TO_NEW_THREAD" });
  });
  it("generic webhook: the event as data", () => {
    const b = JSON.parse(webhookBody("d1", { ...created, at: "2026-12-23T00:00:00Z" }, APP));
    expect(b).toMatchObject({ id: "d1", event: "ticket.created", actor: "Ana", test: false, created_at: "2026-12-23T00:00:00Z" });
    expect(b.data.ticket.url).toBe("https://work.example.com/p/WL/items/12");
    expect(b.data.project).toEqual({ key: "WL", name: "Web" });
  });
  it("describes sprints and docs too", () => {
    expect(describeEvent({ event: "sprint.completed", actor: "Ana", project: { key: "WL", name: "Web" }, sprint: { name: "S1", tickets: 8, done: 6, path: "/p/WL/sprints" } }, APP).body)
      .toBe("Ana completed S1 in Web: 6 of 8 tickets done.");
    expect(describeEvent({ event: "doc.created", actor: "Ana", space: { id: "s", name: "Eng" }, doc: { title: "Spec", path: "/docs/s/d" } }, APP).body).toBe("Ana created a doc in Eng.");
  });
});

describe("signing and safety", () => {
  it("signs timestamp.body with HMAC-SHA256 hex", () => {
    const sig = signWebhook("whsec_test", "1700000000", '{"a":1}');
    expect(sig).toBe(createHmac("sha256", "whsec_test").update('1700000000.{"a":1}').digest("hex"));
  });
  it("spots private and local addresses", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"])
      expect(isPrivateAddress(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "1.1.1.1", "172.32.0.1", "2606:4700::1111"]) expect(isPrivateAddress(ip), ip).toBe(false);
  });
  it("seals and unseals with WORKLOOP_SECRET, and refuses tampering", () => {
    process.env.WORKLOOP_SECRET ??= "unit-test-secret-0123456789abcdef0123456789";
    const s = seal("https://hooks.slack.com/services/T/B/X");
    expect(s.startsWith("v1.")).toBe(true);
    expect(s).not.toContain("hooks.slack.com");
    expect(unseal(s)).toBe("https://hooks.slack.com/services/T/B/X");
    const parts = s.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(() => unseal(parts.join("."))).toThrow();
  });
});

describe("app address on Vercel (no APP_URL set)", () => {
  it("adds https to Vercel's own address and drops a trailing slash", async () => {
    const { normalizeAppUrl } = await import("@/lib/server/env");
    expect(normalizeAppUrl("workloop-abc.vercel.app")).toBe("https://workloop-abc.vercel.app");
    expect(normalizeAppUrl("https://work.example.com/")).toBe("https://work.example.com");
    expect(normalizeAppUrl("localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeAppUrl("http://localhost:3000")).toBe("http://localhost:3000");
    expect(normalizeAppUrl("ftp://x.com")).toBeUndefined();
    expect(normalizeAppUrl(undefined)).toBeUndefined();
  });

  it("builds a status-change message with a working link from Vercel's address", async () => {
    const { normalizeAppUrl } = await import("@/lib/server/env");
    const p: EventPayload = { ...created, event: "ticket.status_changed", from_status: "To do", ticket: { ...created.ticket!, status: "Done" } };
    const m = describeEvent(p, normalizeAppUrl("workloop-abc.vercel.app")!);
    expect(m.url).toBe("https://workloop-abc.vercel.app/p/WL/items/12");
    expect(m.body).toContain("from To do to Done");
    const slack = JSON.parse(build("slack", m).body);
    expect(slack.text).toContain("<https://workloop-abc.vercel.app/p/WL/items/12|");
  });

  it("still sends the message when the app address can't be read", () => {
    const p: EventPayload = { ...created, event: "ticket.status_changed", from_status: "To do" };
    const m = describeEvent(p, "not a url");
    expect(m.url).toBeNull();
    expect(m.title).toContain("WL-12");
  });
});

describe("ticket changes and deletions (1.0.0)", () => {
  it("names the changed fields and keeps the extra ticket fields in webhook bodies", () => {
    const upd: EventPayload = { ...created, event: "ticket.updated", changes: ["title", "due_date", "priority"], ticket: { ...created.ticket!, id: "t1", labels: ["bug"], due_date: "2027-01-06" } };
    expect(describeEvent(upd, APP).body).toBe("Ana changed the title, due date and priority.");
    const body = JSON.parse(webhookBody("d1", upd, APP));
    expect(body.data.changes).toEqual(["title", "due_date", "priority"]);
    expect(body.data.ticket).toMatchObject({ id: "t1", labels: ["bug"], due_date: "2027-01-06", url: "https://work.example.com/p/WL/items/12" });
    expect(describeEvent({ ...created, event: "ticket.deleted" }, APP)).toMatchObject({ body: "Ana moved it to the trash.", url: null });
  });
});
