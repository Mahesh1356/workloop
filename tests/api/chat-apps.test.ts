/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { createHmac } from "node:crypto";
import { admin, makeApi, type TestUser } from "../helpers/users";
import { makeProject, user, type Fixture } from "./integrations-fixtures";

const BASE = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
type Call = { path: string; body: string; headers: Record<string, any> };

/** A fake Slack or Intercom API on a fixed port (the app reads WORKLOOP_TEST_SLACK_API / _INTERCOM_API). */
function fake(port: number, answer: (c: Call) => unknown) {
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const c = { path: req.url ?? "", body, headers: req.headers };
      calls.push(c);
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(answer(c) ?? { ok: true }));
    });
  });
  return {
    calls,
    start: () => new Promise<void>((ok) => server.listen(port, "127.0.0.1", () => ok())),
    stop: () => new Promise<void>((ok) => server.close(() => ok())),
  };
}

async function until<T>(fn: () => T | undefined | null | false | Promise<T | undefined | null | false>, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 200));
  }
}

const SIGNING = "slack-signing-secret-for-tests";
const CLIENT_SECRET = "intercom-client-secret-for-tests";

function slackPost(body: string, ct = "application/x-www-form-urlencoded", secret = SIGNING) {
  const ts = Math.floor(Date.now() / 1000).toString();
  const sig = `v0=${createHmac("sha256", secret).update(`v0:${ts}:${body}`).digest("hex")}`;
  return fetch(`${BASE}/api/v1/integrations/slack`, { method: "POST", headers: { "content-type": ct, "x-slack-request-timestamp": ts, "x-slack-signature": sig }, body });
}
function intercomPost(obj: unknown, secret = CLIENT_SECRET) {
  const raw = JSON.stringify(obj);
  return fetch(`${BASE}/api/v1/integrations/intercom`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-hub-signature": `sha1=${createHmac("sha1", secret).update(raw).digest("hex")}` },
    body: raw,
  });
}

describe("chat apps", () => {
  let owner: TestUser, member: TestUser;
  let P: Fixture;
  const slack = fake(4555, (c) => {
    if (c.path.endsWith("/auth.test")) return { ok: true, team_id: "T123", team: "Acme" };
    if (c.path.endsWith("/users.info")) return { ok: true, user: { profile: { email: owner.email } } };
    return { ok: true };
  });
  const intercom = fake(4556, (c) => (c.path === "/me" ? { type: "admin", id: "991", app: { id_code: "abc123", name: "Acme Support" } } : { type: "conversation_part" }));

  beforeAll(async () => {
    owner = await user("owner", "chat-owner");
    member = await user("member", "chat-member");
    P = await makeProject(owner.id, [{ user_id: owner.id, role: "admin" }, { user_id: member.id, role: "member" }], "C");
    await admin.from("chat_apps").delete().in("provider", ["slack", "teams", "intercom"]);
    await slack.start();
    await intercom.start();
  });
  afterAll(async () => {
    await admin.from("chat_apps").delete().in("provider", ["slack", "teams", "intercom"]);
    await slack.stop();
    await intercom.stop();
  });

  it("only admins see the settings, and secrets never come back", async () => {
    expect((await member.api.get("/admin/chat-apps")).status).toBe(403);
    const r = await owner.api.get("/admin/chat-apps");
    expect(r.status).toBe(200);
    const s = r.body.apps.find((a: any) => a.provider === "slack");
    expect(s.request_url).toMatch(/\/api\/v1\/integrations\/slack$/);
    expect(s.manifest.features.slash_commands[0].command).toBe("/workloop");
    expect(s.manifest.display_information.background_color).toBe("#0c0c0e");

    const saved = await owner.api.patch("/admin/chat-apps/slack", { version: 0, signing_secret: SIGNING, bot_token: "xoxb-test-token", default_project: P.key });
    expect(saved.status).toBe(200);
    expect(saved.body.app.config).toMatchObject({ team_id: "T123", team_name: "Acme", default_project: P.key });
    expect(saved.body.app.has).toEqual({ signing_secret: true, bot_token: true });
    expect(JSON.stringify(saved.body)).not.toContain("xoxb-test-token");
    expect(JSON.stringify(saved.body)).not.toContain(SIGNING);
    const { data } = await admin.from("chat_app_secrets").select("sealed").eq("provider", "slack").single();
    expect(data!.sealed).not.toContain("xoxb");

    expect((await owner.api.patch("/admin/chat-apps/slack", { version: 0, enabled: true })).status).toBe(409);
    const on = await owner.api.patch("/admin/chat-apps/slack", { version: saved.body.app.version, enabled: true });
    expect(on.status).toBe(200);
    expect(on.body.app.enabled).toBe(true);
    expect((await owner.api.patch("/admin/chat-apps/slack", { version: on.body.app.version, bot_token: "not-a-bot-token" })).status).toBe(400);
  });

  it("Slack: refuses unsigned requests and answers help", async () => {
    expect((await slackPost("command=%2Fworkloop&text=help", undefined, "wrong")).status).toBe(401);
    const r = await slackPost("command=%2Fworkloop&text=help&team_id=T123&user_id=U1");
    expect(r.status).toBe(200);
    expect((await r.json()).text).toMatch(/Workloop in Slack/);
    const other = await slackPost("command=%2Fworkloop&text=help&team_id=T999&user_id=U1");
    expect(other.status).toBe(401);
  });

  it("Slack: /workloop creates a ticket as the matching person and answers in the channel", async () => {
    const responseUrl = "http://127.0.0.1:4555/api/respond/1";
    const form = new URLSearchParams({ command: "/workloop", text: "Login button is broken", team_id: "T123", user_id: "U1", response_url: responseUrl, channel_id: "C1" });
    const r = await slackPost(form.toString());
    expect(r.status).toBe(200);
    expect((await r.json()).text).toContain(`Creating a ticket in ${P.key}`);
    const answer = await until(() => slack.calls.find((c) => c.path === "/api/respond/1"));
    const msg = JSON.parse(answer.body);
    expect(msg.response_type).toBe("in_channel");
    expect(msg.text).toMatch(new RegExp(`created <.*/p/${P.key}/items/\\d+\\|${P.key}-\\d+ Login button is broken>`));
    const { data: item } = await admin.from("work_items").select("title,reporter_id").eq("project_id", P.id).eq("title", "Login button is broken").single();
    expect(item!.reporter_id).toBe(owner.id);
  });

  it("Slack: the message shortcut opens a form, and submitting it creates the ticket", async () => {
    const shortcut = { type: "message_action", callback_id: "workloop_create_ticket", trigger_id: "tr1", team: { id: "T123" }, user: { id: "U1" }, channel: { id: "C1" }, response_url: "http://127.0.0.1:4555/api/respond/2", message: { ts: "1.2", text: "Checkout fails on Safari\nsteps…" } };
    expect((await slackPost(new URLSearchParams({ payload: JSON.stringify(shortcut) }).toString())).status).toBe(200);
    const open = await until(() => slack.calls.find((c) => c.path.endsWith("/views.open") && c.body.includes("tr1")));
    const view = JSON.parse(new URLSearchParams(open.body).get("view")!);
    expect(view.blocks[1].element.initial_value).toBe("Checkout fails on Safari");
    const submit = {
      type: "view_submission",
      team: { id: "T123" },
      user: { id: "U1" },
      view: { callback_id: "workloop_ticket_modal", private_metadata: view.private_metadata, state: { values: { project: { v: { value: P.key } }, title: { v: { value: "Safari checkout" } }, description: { v: { value: "From Slack" } } } } },
    };
    const r = await slackPost(new URLSearchParams({ payload: JSON.stringify(submit) }).toString());
    expect(await r.json()).toEqual({ response_action: "clear" });
    const done = await until(() => slack.calls.find((c) => c.path === "/api/respond/2"));
    expect(JSON.parse(done.body).text).toMatch(/Created <.*Safari checkout>/);
    const bad = { ...submit, view: { ...submit.view, state: { values: { project: { v: { value: "??" } }, title: { v: { value: "x" } } } } } };
    expect((await (await slackPost(new URLSearchParams({ payload: JSON.stringify(bad) }).toString())).json()).response_action).toBe("errors");
  });

  it("Slack: link previews show workspace-visible tickets", async () => {
    await admin.from("projects").update({ visibility: "workspace" }).eq("id", P.id);
    const { data: item } = await admin.from("work_items").select("number").eq("project_id", P.id).eq("title", "Login button is broken").single();
    const url = `${BASE}/p/${P.key}/items/${item!.number}`;
    const ev = { type: "event_callback", team_id: "T123", event: { type: "link_shared", unfurl_id: "U.1", source: "conversations_history", links: [{ url, domain: "localhost" }] } };
    expect((await slackPost(JSON.stringify(ev), "application/json")).status).toBe(200);
    const call = await until(() => slack.calls.find((c) => c.path.endsWith("/chat.unfurl")));
    const unfurls = JSON.parse(new URLSearchParams(call.body).get("unfurls")!);
    expect(JSON.stringify(unfurls[url])).toContain("Login button is broken");
    await admin.from("projects").update({ visibility: "private" }).eq("id", P.id);
  });

  it("Slack: answers the URL check before the signing secret is saved", async () => {
    await admin.from("chat_app_secrets").delete().eq("provider", "slack");
    const r = await fetch(`${BASE}/api/v1/integrations/slack`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "url_verification", challenge: "abc" }) });
    expect(await r.json()).toEqual({ challenge: "abc" });
    const cmd = await fetch(`${BASE}/api/v1/integrations/slack`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "command=%2Fworkloop&text=help" });
    expect(cmd.status).toBe(401);
  });

  it("Teams: refuses requests without a Bot Connector token", async () => {
    const r = await fetch(`${BASE}/api/v1/integrations/teams`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "message", text: "help", serviceUrl: "https://smba.trafficmanager.net/amer/" }) });
    expect(r.status).toBe(401);
    expect((await owner.api.patch("/admin/chat-apps/teams", { version: 0, app_id: "not-a-guid" })).status).toBe(400);
  });

  it("Intercom: a note creates a ticket, links the conversation, and status changes are noted back", async () => {
    const saved = await owner.api.patch("/admin/chat-apps/intercom", { version: 0, access_token: "ic-token", client_secret: CLIENT_SECRET, default_project: P.key, region: "eu" });
    expect(saved.status).toBe(200);
    expect(saved.body.app.config).toMatchObject({ admin_id: "991", app_id: "abc123", app_name: "Acme Support", region: "eu" });
    await owner.api.patch("/admin/chat-apps/intercom", { version: saved.body.app.version, enabled: true });

    expect((await intercomPost({ topic: "ping" }, "wrong")).status).toBe(401);
    const note = (body: string) => ({
      type: "notification_event",
      topic: "conversation.admin.noted",
      data: {
        item: {
          type: "conversation",
          id: "777001",
          title: "Can't pay",
          source: { body: "<p>The pay button does nothing</p>" },
          conversation_parts: { conversation_parts: [{ part_type: "note", body, author: { type: "admin", email: owner.email } }] },
        },
      },
    });
    expect((await intercomPost(note("<p>workloop new Payment button dead</p>"))).status).toBe(200);
    const reply = await until(() => intercom.calls.find((c) => c.path === "/conversations/777001/reply"));
    const sent = JSON.parse(reply.body);
    expect(sent).toMatchObject({ message_type: "note", type: "admin", admin_id: "991" });
    expect(sent.body).toMatch(/Created Workloop ticket/);
    expect(reply.headers.authorization).toBe("Bearer ic-token");

    const { data: item } = await admin.from("work_items").select("id,number,version").eq("project_id", P.id).eq("title", "Payment button dead").single();
    const links = await owner.api.get(`/items/${item!.id}/intercom`);
    expect(links.body.links[0]).toMatchObject({ conversation_id: "777001", url: "https://app.intercom.com/a/inbox/abc123/inbox/conversation/777001" });

    const before = intercom.calls.length;
    const moved = await owner.api.patch(`/items/${item!.id}`, { version: item!.version, status_id: P.statuses.done });
    expect(moved.status).toBe(200);
    const statusNote = await until(() => intercom.calls.slice(before).find((c) => c.path === "/conversations/777001/reply" && JSON.parse(c.body).body.includes("Done")));
    expect(JSON.parse(statusNote.body).body).toMatch(/moved from To do to <b>Done<\/b>/);

    // Linking needs the teammate to see the ticket.
    const before2 = intercom.calls.length;
    await intercomPost({ ...note(`<p>workloop link ${P.key}-${item!.number}</p>`), data: { item: { ...note("").data.item, id: "777002", conversation_parts: { conversation_parts: [{ part_type: "note", body: `<p>workloop link ${P.key}-${item!.number}</p>`, author: { type: "admin", email: "nobody@example.com" } }] } } } });
    const refused = await until(() => intercom.calls.slice(before2).find((c) => c.path === "/conversations/777002/reply"));
    expect(JSON.parse(refused.body).body).toMatch(/No Workloop account uses nobody@example.com/);
    expect((await member.api.del(`/items/${item!.id}/intercom/${links.body.links[0].id}`)).status).toBe(200);
  });

  it("the AI connection can't reach chat app settings", async () => {
    const anon = makeApi();
    expect((await anon.get("/admin/chat-apps")).status).toBe(401);
  });
});
