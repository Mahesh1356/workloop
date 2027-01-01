/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { admin, type TestUser } from "../helpers/users";
import { makeProject, user, type Fixture } from "./integrations-fixtures";

type Hit = { headers: IncomingHttpHeaders; body: string };

/** A local receiver the dev server posts to (plain http to 127.0.0.1 is allowed outside production). */
function receiver(status = 200) {
  const hits: Hit[] = [];
  let code = status;
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      hits.push({ headers: req.headers, body });
      res.writeHead(code).end(code < 300 ? "ok" : "nope");
    });
  });
  return {
    hits,
    setStatus: (c: number) => (code = c),
    start: () => new Promise<string>((ok) => server.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${(server.address() as AddressInfo).port}/hook`))),
    stop: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

async function until<T>(fn: () => Promise<T | undefined | null | false>, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 250));
  }
}

describe("chat and webhook notifications", () => {
  let owner: TestUser, dev: TestUser;
  let P: Fixture;
  const rx = receiver();
  let hookUrl = "";

  beforeAll(async () => {
    owner = await user("owner", "notify-owner");
    dev = await user("member", "notify-dev");
    P = await makeProject(owner.id, [{ user_id: owner.id, role: "admin" }, { user_id: dev.id, role: "member" }], "N");
    hookUrl = await rx.start();
  });
  afterAll(async () => {
    await rx.stop();
  });

  it("checks addresses per app and keeps them out of every response", async () => {
    const bad = await owner.api.post("/channels", { project: P.key, kind: "slack", name: "Eng", url: "https://example.com/services/x", events: ["ticket.created"] });
    expect(bad.status).toBe(400);
    expect(bad.body.error.message).toMatch(/Slack/);
    const wrongEvent = await owner.api.post("/channels", { project: P.key, kind: "slack", name: "Eng", url: "https://hooks.slack.com/services/T/B/SECRET9876", events: ["doc.created"] });
    expect(wrongEvent.status).toBe(400);
    const ok = await owner.api.post("/channels", { project: P.key, kind: "slack", name: "Eng", url: "https://hooks.slack.com/services/T/B/SECRET9876", events: ["ticket.created"] });
    expect(ok.status).toBe(201);
    expect(ok.body.signing_secret).toBeNull();
    expect(JSON.stringify(ok.body)).not.toContain("SECRET9876");
    const list = await owner.api.get(`/channels?project=${P.key}`);
    expect(list.body.can_manage).toBe(true);
    expect(JSON.stringify(list.body)).not.toContain("SECRET9876");
    expect(list.body.channels[0].url_hint).toBe("hooks.slack.com/…9876");
    const { data: sealed } = await admin.from("notification_channel_secrets").select("url_sealed").eq("channel_id", ok.body.channel.id).single();
    expect(sealed!.url_sealed).not.toContain("SECRET9876");
    expect((await owner.api.del(`/channels/${ok.body.channel.id}`)).status).toBe(200);
  });

  it("only people whose role manages integrations can see or add channels", async () => {
    const list = await dev.api.get(`/channels?project=${P.key}`);
    expect(list.status).toBe(200);
    expect(list.body).toMatchObject({ can_manage: false, channels: [] });
    const add = await dev.api.post("/channels", { project: P.key, kind: "webhook", name: "Mine", url: hookUrl, events: ["ticket.created"] });
    expect(add.status).toBe(403);
  });

  it("sends signed events to a generic webhook when tickets change", async () => {
    const add = await owner.api.post("/channels", { project: P.key, kind: "webhook", name: "Receiver", url: hookUrl, events: ["ticket.created", "ticket.status_changed", "comment.created"] });
    expect(add.status).toBe(201);
    const secret: string = add.body.signing_secret;
    expect(secret).toMatch(/^whsec_/);

    const item = (await dev.api.post(`/projects/${P.key}/items`, { title: "Notify me" })).body.item;
    const hit = await until(async () => rx.hits.find((h) => JSON.parse(h.body).event === "ticket.created" && JSON.parse(h.body).data.ticket.title === "Notify me"));
    const ts = hit.headers["x-workloop-timestamp"] as string;
    expect(hit.headers["x-workloop-event"]).toBe("ticket.created");
    expect(hit.headers["x-workloop-signature"]).toBe(`sha256=${createHmac("sha256", secret).update(`${ts}.${hit.body}`).digest("hex")}`);
    const body = JSON.parse(hit.body);
    expect(body.actor).toBeTruthy();
    expect(body.data.ticket.key).toBe(`${P.key}-${item.number}`);
    expect(body.data.ticket.url).toMatch(new RegExp(`/p/${P.key}/items/${item.number}$`));

    const moved = await dev.api.patch(`/items/${item.id}`, { version: item.version, status_id: P.statuses.progress });
    expect(moved.status).toBe(200);
    const mv = await until(async () => rx.hits.map((h) => JSON.parse(h.body)).find((b) => b.event === "ticket.status_changed" && b.data.ticket.key === `${P.key}-${item.number}`));
    expect(mv.data.from_status).toBe("To do");
    expect(mv.data.ticket.status).toBe("In progress");

    const log = await owner.api.get(`/channels/${add.body.channel.id}/deliveries`);
    expect(log.body.deliveries.some((d: any) => d.event === "ticket.created" && d.status === "sent" && d.response_status === 200)).toBe(true);
    const ch = (await owner.api.get(`/channels?project=${P.key}`)).body.channels.find((c: any) => c.id === add.body.channel.id);
    expect(ch.last_status).toBe("ok");
  });

  it("sends every ticket change with the changed fields, and deletions (1.0.0)", async () => {
    const add = await owner.api.post("/channels", { project: P.key, kind: "webhook", name: "All changes", url: hookUrl, events: ["ticket.updated", "ticket.deleted"] });
    expect(add.status, JSON.stringify(add.body)).toBe(201);
    const item = (await dev.api.post(`/projects/${P.key}/items`, { title: "Watch all changes" })).body.item;
    const ch = await dev.api.patch(`/items/${item.id}`, { version: item.version, title: "Watch every change", due_date: "2027-01-06" });
    expect(ch.status).toBe(200);
    const upd = await until(async () => rx.hits.map((h) => JSON.parse(h.body)).find((b) => b.event === "ticket.updated" && b.data.ticket.id === item.id));
    expect(upd.data.changes).toEqual(expect.arrayContaining(["title", "due_date"]));
    expect(upd.data.ticket).toMatchObject({ title: "Watch every change", due_date: "2027-01-06", labels: [] });
    expect((await dev.api.del(`/items/${item.id}`)).status).toBe(200);
    await until(async () => rx.hits.map((h) => JSON.parse(h.body)).find((b) => b.event === "ticket.deleted" && b.data.ticket.id === item.id));
    await owner.api.del(`/channels/${add.body.channel.id}`);
  });

  it("records failures, retries later, and sends again on request", async () => {
    const ch = (await owner.api.get(`/channels?project=${P.key}`)).body.channels.find((c: any) => c.name === "Receiver");
    rx.setStatus(500);
    const before = rx.hits.length;
    await dev.api.post(`/projects/${P.key}/items`, { title: "Will fail" });
    const failed = await until(async () => {
      const d = (await owner.api.get(`/channels/${ch.id}/deliveries`)).body.deliveries.find((x: any) => x.status === "failed");
      return d;
    });
    expect(failed.response_status).toBe(500);
    expect(failed.last_error).toMatch(/500/);
    expect(new Date(failed.next_attempt_at).getTime()).toBeGreaterThan(Date.now());
    expect(rx.hits.length).toBeGreaterThan(before);

    rx.setStatus(200);
    expect((await owner.api.post(`/channels/${ch.id}/deliveries/${failed.id}/retry`)).status).toBe(200);
    await until(async () => (await owner.api.get(`/channels/${ch.id}/deliveries`)).body.deliveries.find((x: any) => x.id === failed.id && x.status === "sent"));
  });

  it("test send reports what the app answered, and paused channels get nothing", async () => {
    const ch = (await owner.api.get(`/channels?project=${P.key}`)).body.channels.find((c: any) => c.name === "Receiver");
    const t = await owner.api.post(`/channels/${ch.id}/test`);
    expect(t.status).toBe(200);
    expect(JSON.parse(rx.hits.at(-1)!.body).test).toBe(true);
    rx.setStatus(404);
    const t2 = await owner.api.post(`/channels/${ch.id}/test`);
    expect(t2.status).toBe(400);
    expect(JSON.stringify(t2.body)).toMatch(/404/);
    rx.setStatus(200);

    const off = await owner.api.patch(`/channels/${ch.id}`, { version: ch.version, enabled: false });
    expect(off.status).toBe(200);
    const count = (await admin.from("notification_outbox").select("id", { count: "exact", head: true }).eq("channel_id", ch.id)).count;
    await dev.api.post(`/projects/${P.key}/items`, { title: "While paused" });
    const after = (await admin.from("notification_outbox").select("id", { count: "exact", head: true }).eq("channel_id", ch.id)).count;
    expect(after).toBe(count);

    const rot = await owner.api.post(`/channels/${ch.id}/secret`);
    expect(rot.body.signing_secret).toMatch(/^whsec_/);
  });

  it("delivery results don't bump the version an admin edits against", async () => {
    const ch = (await owner.api.get(`/channels?project=${P.key}`)).body.channels.find((c: any) => c.name === "Receiver");
    await owner.api.post(`/channels/${ch.id}/test`);
    await admin.rpc("notification_result", { p_id: "00000000-0000-0000-0000-000000000000", p_ok: true, p_status: 200, p_error: "", p_give_up: false });
    const again = (await owner.api.get(`/channels?project=${P.key}`)).body.channels.find((c: any) => c.id === ch.id);
    expect((await owner.api.patch(`/channels/${ch.id}`, { version: again.version, name: "Receiver 2" })).status).toBe(200);
  });

  it("docs spaces notify about new docs", async () => {
    const space = (await owner.api.post("/spaces", { name: "Notify space" })).body.space;
    const add = await owner.api.post("/channels", { space: space.id, kind: "webhook", name: "Docs hook", url: hookUrl, events: ["doc.created"] });
    expect(add.status).toBe(201);
    expect((await owner.api.post("/channels", { space: space.id, kind: "webhook", name: "x", url: hookUrl, events: ["ticket.created"] })).status).toBe(400);
    await owner.api.post("/docs", { space_id: space.id, title: "Launch plan" });
    const hit = await until(async () => rx.hits.map((h) => JSON.parse(h.body)).find((b) => b.event === "doc.created" && b.data.doc?.title === "Launch plan"));
    expect(hit.data.space.name).toBe("Notify space");
    expect(hit.data.doc.url).toMatch(/\/docs\//);
  });

  it("users can't read saved addresses or the queue of others", async () => {
    const r = await dev.api.get(`/channels/${(await owner.api.get(`/channels?project=${P.key}`)).body.channels[0].id}/deliveries`);
    expect(r.status).toBe(404);
  });
});
