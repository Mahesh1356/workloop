/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createServer, type Server } from "node:http";
import { createHmac } from "node:crypto";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { admin, uniqueKey, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

const BASE = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";
type Call = { method: string; path: string; body: string };

/** A fake Slack or Bot Framework on a fixed port (the app reads WORKLOOP_TEST_SLACK_API / _TEAMS_API). */
function fake(port: number, answer: (c: Call) => unknown) {
  const calls: Call[] = [];
  const server: Server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const c = { method: req.method ?? "GET", path: req.url ?? "", body };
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
function slackPost(body: string) {
  const ts = Math.floor(Date.now() / 1000).toString();
  const sig = `v0=${createHmac("sha256", SIGNING).update(`v0:${ts}:${body}`).digest("hex")}`;
  return fetch(`${BASE}/api/v1/integrations/slack`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", "x-slack-request-timestamp": ts, "x-slack-signature": sig },
    body,
  });
}
const payload = (p: unknown) => new URLSearchParams({ payload: JSON.stringify(p) }).toString();
const viewOf = (c: Call) => JSON.parse(new URLSearchParams(c.body).get("view")!);

const TEAMS_APP = "11111111-2222-3333-4444-555555555555";
const SVC = "http://127.0.0.1:4558/svc/";

/** Filling Workloop forms from Slack and Microsoft Teams. */
describe("forms in Slack and Teams", () => {
  let owner: TestUser, member: TestUser, stranger: TestUser;
  let key: string, projectId: string;
  let bugForm: any, publicForm: any, fileForm: any;
  const emails: Record<string, string> = {};

  const slack = fake(4555, (c) => {
    if (c.path.endsWith("/auth.test")) return { ok: true, team_id: "T123", team: "Acme" };
    if (c.path.endsWith("/users.info")) {
      const id = new URLSearchParams(c.body).get("user") ?? "";
      return emails[id] ? { ok: true, user: { profile: { email: emails[id] } } } : { ok: true, user: { profile: {} } };
    }
    if (c.path.endsWith("/conversations.list")) {
      return {
        ok: true,
        channels: [
          { id: "C_SUPPORT", name: "support", is_private: false, is_member: false },
          { id: "C_SECRET", name: "secret", is_private: true, is_member: false },
          { id: "C_TEAM", name: "team-only", is_private: true, is_member: true },
        ],
      };
    }
    if (c.path.endsWith("/chat.postMessage")) return { ok: true, channel: new URLSearchParams(c.body).get("channel"), ts: "1700000000.000100" };
    if (c.path.endsWith("/chat.getPermalink")) return { ok: true, permalink: "https://acme.slack.com/archives/C_SUPPORT/p1700000000000100" };
    return { ok: true };
  });

  let jwk: any, privateKey: CryptoKey;
  const teams = fake(4558, (c) => {
    if (c.path === "/keys") return { keys: [jwk] };
    const m = /\/members\/([^/?]+)$/.exec(c.path);
    if (m) {
      const email = emails[decodeURIComponent(m[1])];
      return email ? { id: m[1], email } : { id: m[1] };
    }
    if (/\/v3\/teams\/[^/]+\/conversations$/.test(c.path)) return { conversations: [{ id: "19:general@thread.tacv2", name: null }, { id: "19:support@thread.tacv2", name: "Support" }] };
    return { id: "activity-1" };
  });

  async function teamsPost(activity: any) {
    const token = await new SignJWT({ serviceUrl: SVC })
      .setProtectedHeader({ alg: "RS256", kid: "test-key" })
      .setIssuer("https://api.botframework.com")
      .setAudience(TEAMS_APP)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    return fetch(`${BASE}/api/v1/integrations/teams`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ channelId: "msteams", serviceUrl: SVC, recipient: { id: "28:bot", name: "Workloop" }, ...activity }),
    });
  }

  const fields = [
    { id: "q1title", type: "short_text", label: "What's wrong?", required: true },
    { id: "q2detail", type: "long_text", label: "Details" },
    { id: "q3prio", type: "dropdown", label: "How urgent?", options: ["Low", "High", "Urgent"] },
    { id: "q4when", type: "date", label: "Needed by" },
    { id: "q5area", type: "checkbox", label: "Area", options: ["Web, desktop", "Mobile"] },
    { id: "q6stars", type: "rating", label: "How bad?", max: 5 },
  ];

  async function newForm(title: string, patch: Record<string, unknown>) {
    const c = await owner.api.post("/forms", { title });
    const r = await owner.api.patch(`/forms/${c.body.form.id}`, { version: c.body.form.version, fields, ...patch });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const p = await owner.api.post(`/forms/${c.body.form.id}/publish`, { version: r.body.form.version });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    return p.body.form;
  }

  beforeAll(async () => {
    [owner, member, stranger] = await Promise.all([user("owner", "fc-owner"), user("member", "fc-member"), user("member", "fc-stranger")]);
    emails.U_MEMBER = member.email;
    emails.U_STRANGER = stranger.email;
    emails["29:member"] = member.email;
    key = uniqueKey("FC");
    const p = await owner.api.post("/projects", { key, name: `Chat forms ${key}`, visibility: "private", method: "kanban" });
    projectId = p.body.project.id;
    await owner.api.post(`/projects/${key}/members`, { user_id: member.id, role: "member" });
    await admin.from("rate_limit_hits").delete().like("key", "form_submit:%");
    await admin.from("chat_apps").delete().in("provider", ["slack", "teams"]);
    await admin.from("chat_conversations").delete().eq("provider", "teams");

    const kp = await generateKeyPair("RS256", { extractable: true });
    privateKey = kp.privateKey as CryptoKey;
    jwk = { ...(await exportJWK(kp.publicKey)), kid: "test-key", endorsements: ["msteams"] };
    await slack.start();
    await teams.start();

    const s = await owner.api.patch("/admin/chat-apps/slack", { version: 0, signing_secret: SIGNING, bot_token: "xoxb-test-token" });
    expect(s.status, JSON.stringify(s.body)).toBe(200);
    expect((await owner.api.patch("/admin/chat-apps/slack", { version: s.body.app.version, enabled: true })).status).toBe(200);
    const t = await owner.api.patch("/admin/chat-apps/teams", { version: 0, app_id: TEAMS_APP, app_password: "teams-secret" });
    expect(t.status, JSON.stringify(t.body)).toBe(200);
    expect((await owner.api.patch("/admin/chat-apps/teams", { version: t.body.app.version, enabled: true })).status).toBe(200);

    const ticket = { ticket_enabled: true, ticket_project_id: projectId, ticket_map: { title_field: "q1title", description_field: "q2detail", priority_field: "q3prio", include_all: true } };
    bugForm = await newForm(`Bug report ${key}`, { access: "project", access_project_id: projectId, ...ticket });
    publicForm = await newForm("Feedback", { access: "public" });
    fileForm = await newForm(`Upload ${key}`, { fields: [...fields, { id: "q7file", type: "file", label: "Screenshot" }] });
  });

  afterAll(async () => {
    await admin.from("chat_apps").delete().in("provider", ["slack", "teams"]);
    await admin.from("chat_conversations").delete().eq("provider", "teams");
    await slack.stop();
    await teams.stop();
  });

  it("Send to Slack lists channels and posts the form with a Fill form button", async () => {
    expect((await member.api.get(`/forms/${bugForm.id}/send-targets?provider=slack`)).status).toBe(404);
    const t = await owner.api.get(`/forms/${bugForm.id}/send-targets?provider=slack`);
    expect(t.status).toBe(200);
    expect(t.body.connected).toBe(true);
    expect(t.body.targets.map((x: any) => x.id)).toEqual(["C_SUPPORT", "C_TEAM"]); // a private channel without the app is left out

    expect((await member.api.post(`/forms/${bugForm.id}/send`, { provider: "slack", channel: "C_SUPPORT" })).status).toBe(404);
    const sent = await owner.api.post(`/forms/${bugForm.id}/send`, { provider: "slack", channel: "C_SUPPORT", message: "Found a bug? Tell us here." });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    expect(sent.body.url).toContain("slack.com/archives");
    const post = slack.calls.filter((c) => c.path.endsWith("/chat.postMessage")).at(-1)!;
    const args = new URLSearchParams(post.body);
    expect(args.get("channel")).toBe("C_SUPPORT");
    const blocks = JSON.parse(args.get("blocks")!);
    expect(blocks[0].text.text).toContain("Found a bug? Tell us here.");
    const buttons = blocks[1].elements;
    expect(buttons[0]).toMatchObject({ action_id: "workloop_fill_form", value: bugForm.id });
    expect(buttons[1].url).toContain(`/f/${bugForm.slug}`);

    // Forms with file questions only get the browser link.
    await owner.api.post(`/forms/${fileForm.id}/send`, { provider: "slack", channel: "C_SUPPORT" });
    const filePost = JSON.parse(new URLSearchParams(slack.calls.filter((c) => c.path.endsWith("/chat.postMessage")).at(-1)!.body).get("blocks")!);
    expect(filePost[1].elements).toHaveLength(1);
    expect(filePost[2].elements[0].text).toMatch(/asks for files/);
  });

  it("Slack: Fill form opens a window, and sending it saves the response, makes the ticket and replies in the thread", async () => {
    const press = {
      type: "block_actions",
      team: { id: "T123" },
      user: { id: "U_MEMBER", name: "mira" },
      trigger_id: "trig-fill",
      channel: { id: "C_SUPPORT" },
      message: { ts: "1700000000.000100" },
      response_url: "http://127.0.0.1:4555/api/respond/fill",
      actions: [{ action_id: "workloop_fill_form", value: bugForm.id }],
    };
    expect((await slackPost(payload(press))).status).toBe(200);
    const open = await until(() => slack.calls.find((c) => c.path.endsWith("/views.open") && c.body.includes("trig-fill")));
    const view = viewOf(open);
    expect(view.callback_id).toBe("workloop_form_modal");
    expect(view.blocks.map((b: any) => b.block_id)).toEqual(fields.map((f) => f.id));
    expect(view.blocks[0].optional).toBe(false);
    expect(view.blocks[4].element.type).toBe("checkboxes");
    expect(view.blocks[4].element.options[0]).toEqual({ text: { type: "plain_text", text: "Web, desktop" }, value: "0" });

    const submit = (values: any) => ({ type: "view_submission", team: { id: "T123" }, user: { id: "U_MEMBER", name: "mira" }, view: { callback_id: "workloop_form_modal", private_metadata: view.private_metadata, blocks: view.blocks, state: { values } } });
    const missing = await slackPost(payload(submit({ q1title: { v: { value: "" } } })));
    expect(await missing.json()).toMatchObject({ response_action: "errors", errors: { q1title: expect.any(String) } });

    const ok = await slackPost(
      payload(
        submit({
          q1title: { v: { value: "Export button does nothing" } },
          q2detail: { v: { value: "Clicked it twice." } },
          q3prio: { v: { selected_option: { value: "1" } } },
          q4when: { v: { selected_date: "2027-01-20" } },
          q5area: { v: { selected_options: [{ value: "0" }, { value: "1" }] } },
          q6stars: { v: { selected_option: { value: "4" } } },
        }),
      ),
    );
    expect(await ok.json()).toEqual({ response_action: "clear" });

    const reply = await until(() => slack.calls.find((c) => c.path.endsWith("/chat.postMessage") && new URLSearchParams(c.body).get("thread_ts") === "1700000000.000100"));
    const text = new URLSearchParams(reply.body).get("text")!;
    expect(text).toMatch(new RegExp(`<@U_MEMBER> sent response #1 to \\*Bug report ${key}\\*\\. Ticket <.*/p/${key}/items/1\\|${key}-1> \\(private project\\)`));

    const { data: r } = await admin.from("form_responses").select("answers,submitted_by,source,source_meta,work_item_id").eq("form_id", bugForm.id).single();
    expect(r).toMatchObject({ submitted_by: member.id, source: "slack", source_meta: { user_id: "U_MEMBER", channel: "C_SUPPORT", team: "T123" } });
    expect(r!.answers).toMatchObject({ q1title: "Export button does nothing", q3prio: "High", q5area: ["Web, desktop", "Mobile"], q6stars: 4, q4when: "2027-01-20" });
    const { data: item } = await admin.from("work_items").select("title,priority,reporter_id,form_id").eq("id", r!.work_item_id!).single();
    expect(item).toMatchObject({ title: "Export button does nothing", priority: "high", reporter_id: member.id, form_id: bugForm.id });
  });

  it("Slack: people outside the form's project can't open it", async () => {
    const press = { type: "block_actions", team: { id: "T123" }, user: { id: "U_STRANGER" }, trigger_id: "trig-stranger", channel: { id: "C_SUPPORT" }, response_url: "http://127.0.0.1:4555/api/respond/stranger", actions: [{ action_id: "workloop_fill_form", value: bugForm.id }] };
    await slackPost(payload(press));
    const said = await until(() => slack.calls.find((c) => c.path === "/api/respond/stranger"));
    expect(JSON.parse(said.body).text).toContain(`don't have access to "Bug report ${key}"`);
    expect(slack.calls.some((c) => c.body.includes("trig-stranger") && c.path.endsWith("/views.open"))).toBe(false);
  });

  it("Slack: someone without a Workloop account can fill a public form, saved under their Slack name", async () => {
    const press = { type: "block_actions", team: { id: "T123" }, user: { id: "U_GUEST", name: "dana.vendor" }, trigger_id: "trig-guest", channel: { id: "C_SUPPORT" }, message: { ts: "1700000000.000200" }, actions: [{ action_id: "workloop_fill_form", value: publicForm.id }] };
    await slackPost(payload(press));
    const view = viewOf(await until(() => slack.calls.find((c) => c.path.endsWith("/views.open") && c.body.includes("trig-guest"))));
    const res = await slackPost(payload({ type: "view_submission", team: { id: "T123" }, user: { id: "U_GUEST", name: "dana.vendor" }, view: { callback_id: "workloop_form_modal", private_metadata: view.private_metadata, blocks: view.blocks, state: { values: { q1title: { v: { value: "Love the new board" } } } } } }));
    expect(await res.json()).toEqual({ response_action: "clear" });
    await until(() => slack.calls.find((c) => new URLSearchParams(c.body).get("thread_ts") === "1700000000.000200"));
    const { data: r } = await admin.from("form_responses").select("submitted_by,source,source_meta").eq("form_id", publicForm.id).single();
    expect(r).toMatchObject({ submitted_by: null, source: "slack", source_meta: { name: "dana.vendor" } });
    const list = await owner.api.get(`/forms/${publicForm.id}/responses`);
    expect(list.body.responses[0].source_meta.name).toBe("dana.vendor");
  });

  it("Slack: /workloop form lists the forms a person can fill", async () => {
    const r = await slackPost(new URLSearchParams({ command: "/workloop", text: `form ${key}`, team_id: "T123", user_id: "U_MEMBER", channel_id: "C_SUPPORT", trigger_id: "trig-list" }).toString());
    const body = await r.json();
    expect(body.response_type).toBe("ephemeral");
    const rows = body.blocks.filter((b: any) => b.accessory);
    const bug = rows.find((b: any) => b.text.text.includes(`Bug report ${key}`));
    expect(bug.accessory).toMatchObject({ action_id: "workloop_fill_form", value: bugForm.id });
    const upload = rows.find((b: any) => b.text.text.includes(`Upload ${key}`));
    expect(upload.accessory.url).toContain(`/f/${fileForm.slug}`); // file questions open in the browser
    const stranger = await slackPost(new URLSearchParams({ command: "/workloop", text: `form bug report ${key}`, team_id: "T123", user_id: "U_STRANGER", channel_id: "C_SUPPORT", trigger_id: "trig-list2" }).toString());
    expect((await stranger.json()).text).toMatch(/No form you can fill matches/);
    // One exact match opens the window straight away.
    const direct = await slackPost(new URLSearchParams({ command: "/workloop", text: `form Bug report ${key}`, team_id: "T123", user_id: "U_MEMBER", channel_id: "C_SUPPORT", trigger_id: "trig-direct" }).toString());
    expect(direct.status).toBe(200);
    await until(() => slack.calls.find((c) => c.path.endsWith("/views.open") && c.body.includes("trig-direct")));
    // A capitalised project key still creates a ticket the old way.
    const help = await slackPost(new URLSearchParams({ command: "/workloop", text: "help", team_id: "T123", user_id: "U_MEMBER" }).toString());
    expect((await help.json()).text).toContain("/workloop form");
  });

  it("Teams: remembers channels when added to a team, and Send to Teams posts the form card there", async () => {
    const added = await teamsPost({
      type: "conversationUpdate",
      id: "u1",
      from: { id: "29:member" },
      conversation: { id: "19:general@thread.tacv2", conversationType: "channel", tenantId: "tenant-1" },
      membersAdded: [{ id: "28:bot" }],
      channelData: { team: { id: "19:general@thread.tacv2", name: "Acme" }, tenant: { id: "tenant-1" } },
    });
    expect(added.status).toBe(200);
    const t = await until(async () => {
      const r = await owner.api.get(`/forms/${bugForm.id}/send-targets?provider=teams`);
      return r.body.targets?.length === 2 ? r : null;
    });
    expect(t.body.targets.map((x: any) => x.name)).toEqual(["Acme › General", "Acme › Support"]);

    const sent = await owner.api.post(`/forms/${bugForm.id}/send`, { provider: "teams", channel: "19:support@thread.tacv2" });
    expect(sent.status, JSON.stringify(sent.body)).toBe(200);
    const post = teams.calls.filter((c) => c.method === "POST" && c.path.includes("19%3Asupport%40thread.tacv2/activities")).at(-1)!;
    const card = JSON.parse(post.body).attachments[0].content;
    expect(card.actions[0]).toMatchObject({ type: "Action.Submit", title: "Fill form", data: { msteams: { type: "task/fetch" }, wl: "fill_form", form: bugForm.id } });
    expect((await owner.api.post(`/forms/${bugForm.id}/send`, { provider: "teams", channel: "19:unknown@thread.tacv2" })).status).toBe(400);
  });

  it("Teams: Fill form opens a dialog card; sending checks answers, saves, and replies under the card", async () => {
    const base = {
      from: { id: "29:member", name: "Mira", aadObjectId: "aad-mira" },
      conversation: { id: "19:support@thread.tacv2;messageid=1700", conversationType: "channel", tenantId: "tenant-1" },
      channelData: { team: { id: "19:general@thread.tacv2" }, channel: { id: "19:support@thread.tacv2" } },
      replyToId: "1700",
    };
    const fetchTask = await teamsPost({ ...base, type: "invoke", name: "task/fetch", id: "i1", value: { data: { wl: "fill_form", form: bugForm.id } } });
    const task = (await fetchTask.json()).task;
    expect(task.type).toBe("continue");
    const card = task.value.card.content;
    expect(card.body.filter((b: any) => b.id).map((b: any) => b.id)).toEqual(fields.map((f) => `q_${f.id}`));

    const bad = await teamsPost({ ...base, type: "invoke", name: "task/submit", id: "i2", value: { data: { wl: "submit_form", form: bugForm.id, q_q3prio: "2" } } });
    const again = (await bad.json()).task;
    expect(again.type).toBe("continue");
    expect(JSON.stringify(again.value.card.content)).toContain("Some answers need another look");

    const good = await teamsPost({
      ...base,
      type: "invoke",
      name: "task/submit",
      id: "i3",
      value: { data: { wl: "submit_form", form: bugForm.id, q_q1title: "Teams login loops", q_q3prio: "2", q_q5area: "1", q_q6stars: "5" } },
    });
    const done = (await good.json()).task;
    expect(done.type).toBe("message");
    expect(done.value).toMatch(new RegExp(`^Sent\\. Your request is ticket ${key}-\\d+\\.$`));
    const reply = await until(() => teams.calls.find((c) => c.method === "POST" && c.path.endsWith("/activities/1700")));
    expect(JSON.parse(reply.body).text).toMatch(new RegExp(`fc-member .+ sent response #\\d+ to \\*\\*Bug report ${key}\\*\\*\\. Ticket \\[`));
    const { data: r } = await admin.from("form_responses").select("submitted_by,source,answers").eq("form_id", bugForm.id).eq("source", "teams").single();
    expect(r).toMatchObject({ submitted_by: member.id, answers: { q1title: "Teams login loops", q3prio: "Urgent", q5area: ["Mobile"], q6stars: 5 } });
  });

  it("Teams: '@Workloop form' lists the forms the person can fill", async () => {
    const r = await teamsPost({
      type: "message",
      id: "m1",
      text: `<at>Workloop</at> form bug report ${key}`,
      from: { id: "29:member", name: "Mira" },
      conversation: { id: "19:support@thread.tacv2;messageid=m1", conversationType: "channel", tenantId: "tenant-1" },
    });
    expect(r.status).toBe(200);
    const reply = await until(() => teams.calls.find((c) => c.method === "POST" && c.path.endsWith("/activities/m1")));
    const card = JSON.parse(reply.body).attachments[0].content;
    expect(JSON.stringify(card)).toContain("Bug report");
    expect(JSON.stringify(card)).toContain('"wl":"fill_form"');
  });

  it("the ticket's From form block names where it was filled, and the summary counts chat responses", async () => {
    const { data: r } = await admin.from("form_responses").select("work_item_id").eq("form_id", bugForm.id).eq("source", "slack").single();
    const src = await member.api.get(`/items/${r!.work_item_id}/form-source`);
    expect(src.status).toBe(200);
    expect(src.body.source).toMatchObject({ source: "slack", form_title: `Bug report ${key}`, public_visitor: false });
    const summary = await owner.api.get(`/forms/${bugForm.id}/summary`);
    expect(summary.status).toBe(200);
    expect(JSON.stringify(summary.body)).toContain("Teams login loops");
  });
});
