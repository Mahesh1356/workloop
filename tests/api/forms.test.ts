/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import { BASE_URL } from "../helpers/env";
import { admin, makeApi, uniqueKey, type TestUser } from "../helpers/users";
import { user } from "./integrations-fixtures";

/** Forms: building, sharing, filling (signed in and public), responses and tickets. */
describe("forms", () => {
  let owner: TestUser;
  let member: TestUser;
  let outsider: TestUser; // a member who isn't in the project
  let guest: TestUser;
  let key: string;
  let projectId: string;
  let review: string;
  const anon = makeApi();

  beforeAll(async () => {
    [owner, member, outsider, guest] = await Promise.all([user("owner"), user("member", "fmember"), user("member", "foutsider"), user("guest", "fguest")]);
    key = uniqueKey("FM");
    const p = await owner.api.post("/projects", { key, name: `Forms ${key}`, visibility: "private", method: "kanban" });
    expect(p.status).toBe(201);
    projectId = p.body.project.id;
    expect((await owner.api.post(`/projects/${key}/members`, { user_id: member.id, role: "member" })).status).toBe(201);
    const meta = await owner.api.get(`/projects/${key}/items/meta`);
    review = meta.body.statuses.find((s: any) => s.name === "In review").id;
    await admin.from("rate_limit_hits").delete().like("key", "form_submit:%");
  });

  const fields = [
    { id: "q1title", type: "short_text", label: "What's wrong?", required: true },
    { id: "q2detail", type: "long_text", label: "Details" },
    { id: "q3prio", type: "dropdown", label: "How urgent?", options: ["Low", "High", "Urgent"] },
    { id: "q4when", type: "date", label: "Needed by" },
    { id: "q5area", type: "checkbox", label: "Area", options: ["Web", "Mobile"] },
    { id: "q6stars", type: "rating", label: "How bad?", max: 5 },
    { id: "q7file", type: "file", label: "Screenshot" },
  ];

  async function newForm(by: TestUser, patch: Record<string, unknown> = {}) {
    const c = await by.api.post("/forms", { title: "Bug report" });
    expect(c.status).toBe(201);
    const r = await by.api.patch(`/forms/${c.body.form.id}`, { version: c.body.form.version, fields, ...patch });
    expect(r.status, JSON.stringify(r.body)).toBe(200);
    const p = await by.api.post(`/forms/${c.body.form.id}/publish`, { version: r.body.form.version });
    expect(p.status, JSON.stringify(p.body)).toBe(200);
    return p.body.form;
  }

  it("members create forms; guests can't (forms.create)", async () => {
    const f = await member.api.post("/forms", { title: "Design requests" });
    expect(f.status).toBe(201);
    expect(f.body.form.slug).toMatch(/^[A-Za-z0-9_-]{22}$/);
    expect(f.body.form.fields).toHaveLength(1);
    expect((await guest.api.post("/forms", {})).status).toBe(403);
    const me = await member.api.get("/me");
    expect(me.body.permissions).toContain("forms.create");
  });

  it("checks questions and ticket mapping", async () => {
    const c = (await owner.api.post("/forms", {})).body.form;
    const bad = await owner.api.patch(`/forms/${c.id}`, { version: c.version, fields: [{ id: "abcd", type: "dropdown", label: "Pick", options: [] }] });
    expect(bad.status).toBe(400);
    const wrongMap = await owner.api.patch(`/forms/${c.id}`, { version: c.version, fields, ticket_map: { priority_field: "q1title" } });
    expect(wrongMap.status).toBe(400);
    const noProject = await owner.api.patch(`/forms/${c.id}`, { version: c.version, ticket_enabled: true });
    expect(noProject.status).toBe(400);
  });

  it("workspace forms: members fill them signed in, guests and visitors can't", async () => {
    const form = await newForm(owner);
    const anonGet = await anon.get(`/public/forms/${form.slug}`);
    expect(anonGet.status).toBe(401);
    expect(anonGet.body.error.details.sign_in).toBe(true);
    expect((await guest.api.get(`/public/forms/${form.slug}`)).status).toBe(404);
    const g = await member.api.get(`/public/forms/${form.slug}`);
    expect(g.status).toBe(200);
    expect(g.body.form.fields).toHaveLength(fields.length);
    expect(g.body.form.ticket_map).toBeUndefined();

    const missing = await member.api.post(`/public/forms/${form.slug}/submit`, { answers: {} });
    expect(missing.status).toBe(400);
    expect(missing.body.error.details.q1title).toBeTruthy();
    const badChoice = await member.api.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "x", q3prio: "Nope" } });
    expect(badChoice.status).toBe(400);

    const ok = await member.api.post(`/public/forms/${form.slug}/submit`, {
      answers: { q1title: "  Login fails  ", q3prio: "High", q5area: ["Mobile"], q6stars: 4, q4when: "2027-01-15", extra: "dropped" },
    });
    expect(ok.status).toBe(201);
    expect(ok.body.number).toBe(1);

    // The member sees only their own response; the form's owner sees all.
    const list = await owner.api.get(`/forms/${form.id}/responses`);
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    const r = list.body.responses[0];
    expect(r.answers).toEqual({ q1title: "Login fails", q3prio: "High", q5area: ["Mobile"], q6stars: 4, q4when: "2027-01-15" });
    expect(r.submitted_by).toBe(member.id);
    expect(r.source).toBe("web");
    expect((await member.api.get(`/forms/${form.id}/responses`)).status).toBe(404);
  });

  it("project forms: only that project's members can fill them", async () => {
    const form = await newForm(owner, { access: "project", access_project_id: projectId });
    expect((await member.api.get(`/public/forms/${form.slug}`)).status).toBe(200);
    expect((await outsider.api.get(`/public/forms/${form.slug}`)).status).toBe(404);
    expect((await outsider.api.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "hi" } })).status).toBe(404);
  });

  it("WL-30: a form can be for the members of several projects", async () => {
    // The older single-project field still works, and fills the list.
    const form = await newForm(owner, { access: "project", access_project_id: projectId });
    expect(form.access_project_ids).toEqual([projectId]);
    // A second private project that only the outsider is in (besides the owner).
    const key2 = uniqueKey("FN");
    const p2 = await owner.api.post("/projects", { key: key2, name: `Forms ${key2}`, visibility: "private", method: "kanban" });
    expect((await owner.api.post(`/projects/${key2}/members`, { user_id: outsider.id, role: "member" })).status).toBe(201);
    const both = await owner.api.patch(`/forms/${form.id}`, { version: form.version, access_project_ids: [projectId, p2.body.project.id] });
    expect(both.status, JSON.stringify(both.body)).toBe(200);
    expect(both.body.form.access_project_ids).toHaveLength(2);
    expect(both.body.form.access_project_id).toBe(projectId);
    expect((await member.api.get(`/public/forms/${form.slug}`)).status).toBe(200);
    expect((await outsider.api.get(`/public/forms/${form.slug}`)).status).toBe(200);
    expect((await guest.api.get(`/public/forms/${form.slug}`)).status).toBe(404);
    // The list can't be empty while the form is for chosen projects.
    expect((await owner.api.patch(`/forms/${form.id}`, { version: both.body.form.version, access_project_ids: [] })).status).toBe(400);
    // Leaving project access clears the list.
    const ws = await owner.api.patch(`/forms/${form.id}`, { version: both.body.form.version, access: "workspace" });
    expect(ws.body.form.access_project_ids).toEqual([]);
    expect(ws.body.form.access_project_id).toBeNull();
  });

  it("public forms: no sign-in, spam trap and a per-sender limit", async () => {
    const form = await newForm(owner, { access: "public", thank_you: "Got it, we'll be in touch." });
    const g = await anon.get(`/public/forms/${form.slug}`);
    expect(g.status).toBe(200);
    expect(g.headers.get("x-robots-tag")).toContain("noindex");

    const trap = await anon.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "buy now" }, website: "http://spam.example" });
    expect(trap.status).toBe(201);
    expect(trap.body.thank_you).toBe("Got it, we'll be in touch.");
    expect((await owner.api.get(`/forms/${form.id}/responses`)).body.total).toBe(0);

    const sent = await anon.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "Price page is wrong" } });
    expect(sent.status).toBe(201);
    expect(sent.body.ticket).toBeUndefined();
    const resp = (await owner.api.get(`/forms/${form.id}/responses`)).body.responses[0];
    expect(resp.submitted_by).toBeNull();

    // 10 per 10 minutes per sender.
    let last = 0;
    for (let i = 0; i < 10; i++) last = (await anon.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: `n${i}` } })).status;
    expect(last).toBe(429);
    await admin.from("rate_limit_hits").delete().like("key", "form_submit:%");
  });

  it("public file uploads land in storage; only managers open them", async () => {
    const form = await newForm(owner, { access: "public" });
    const fd = new FormData();
    fd.set("answers", JSON.stringify({ q1title: "With a file" }));
    fd.append("file:q7file", new Blob(["hello"], { type: "text/plain" }), "note.txt");
    const res = await fetch(`${BASE_URL}/api/v1/public/forms/${form.slug}/submit`, { method: "POST", body: fd });
    expect(res.status).toBe(201);
    const r = (await owner.api.get(`/forms/${form.id}/responses`)).body.responses[0];
    expect(r.answers.q7file[0]).toMatchObject({ name: "note.txt", size: 5 });
    const open = await owner.api.get(`/forms/${form.id}/responses/${r.id}/files?field=q7file&i=0`);
    expect(open.status).toBe(302);
    expect((await member.api.get(`/forms/${form.id}/responses/${r.id}/files?field=q7file&i=0`)).status).toBe(404);

    const html = new FormData();
    html.set("answers", JSON.stringify({ q1title: "Bad file" }));
    html.append("file:q7file", new Blob(["<script>"], { type: "text/html" }), "x.html");
    expect((await fetch(`${BASE_URL}/api/v1/public/forms/${form.slug}/submit`, { method: "POST", body: html })).status).toBe(400);

    // Deleting the response removes its files.
    expect((await owner.api.del(`/forms/${form.id}/responses/${r.id}`)).status).toBe(200);
    const left = await admin.storage.from("workloop").list(`forms/${form.id}`);
    expect((left.data ?? []).length).toBe(0);
  });

  it("'Create a ticket for every response' makes a ticket with the Form badge data, even for public visitors", async () => {
    const form = await newForm(owner, {
      access: "public",
      ticket_enabled: true,
      ticket_project_id: projectId,
      ticket_status_id: review,
      ticket_map: { title_field: "q1title", description_field: "q2detail", priority_field: "q3prio", due_field: "q4when", include_all: true },
    });
    const sent = await anon.post(`/public/forms/${form.slug}/submit`, {
      answers: { q1title: "Checkout button missing", q2detail: "On Safari.\nSince Monday.", q3prio: "Urgent", q4when: "2027-02-01", q6stars: 5 },
    });
    expect(sent.status).toBe(201);

    const resp = (await owner.api.get(`/forms/${form.id}/responses`)).body.responses[0];
    expect(resp.work_item_id).toBeTruthy();
    expect(resp.ticket_created_by).toBeNull();
    expect(resp.ticket.project.key).toBe(key);

    const items = await owner.api.get(`/projects/${key}/items?form=any`);
    const it = items.body.items.find((i: any) => i.id === resp.work_item_id);
    expect(it).toMatchObject({ title: "Checkout button missing", priority: "urgent", due_date: "2027-02-01", status_id: review, form_id: form.id, reporter_id: null });
    expect((await owner.api.get(`/projects/${key}/items?form=none`)).body.items.some((i: any) => i.id === it.id)).toBe(false);
    expect((await owner.api.get(`/projects/${key}/items?form=${form.id}`)).body.items.map((i: any) => i.id)).toContain(it.id);

    const src = await member.api.get(`/items/${it.id}/form-source`);
    expect(src.body.source).toMatchObject({ form_id: form.id, form_title: "Bug report", public_visitor: true, automatic: true, source: "web", can_open: false, response_number: 1 });
    expect((await owner.api.get(`/items/${it.id}/form-source`)).body.source.can_open).toBe(true);
    // Someone who can't see the project gets nothing.
    expect((await outsider.api.get(`/items/${it.id}/form-source`)).body.source).toBeNull();

    // The history names the form.
    const act = await admin.from("activity_log").select("actor_label").eq("work_item_id", it.id).eq("action", "insert");
    expect(act.data?.[0]?.actor_label).toBe("form");

    // Filter choices for the project.
    const pf = await member.api.get(`/projects/${key}/forms`);
    expect(pf.body.forms).toEqual([{ id: form.id, title: "Bug report", tickets: 1 }]);

    // Board cards carry form_id too.
    const board = await owner.api.get(`/projects/${key}/board?sprint=all`);
    expect(board.body.items.find((c: any) => c.id === it.id).form_id).toBe(form.id);
  });

  it("signed-in senders who can see the project get the ticket key", async () => {
    const form = await newForm(owner, { ticket_enabled: true, ticket_project_id: projectId });
    const sent = await member.api.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "Need a laptop" } });
    expect(sent.status).toBe(201);
    expect(sent.body.ticket.key).toMatch(new RegExp(`^${key}-\\d+$`));
    const mine = await outsider.api.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "Me too" } });
    expect(mine.status).toBe(201);
    expect(mine.body.ticket).toBeUndefined();
  });

  it("'Create ticket' turns one response into a ticket by hand, once", async () => {
    const form = await newForm(owner);
    await member.api.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "One by hand", q6stars: 2 } });
    const resp = (await owner.api.get(`/forms/${form.id}/responses`)).body.responses[0];
    expect(resp.work_item_id).toBeNull();

    // Without a project to put it in.
    expect((await owner.api.post(`/forms/${form.id}/responses/${resp.id}/ticket`, {})).status).toBe(400);
    // A member who isn't the form's owner can't.
    expect((await member.api.post(`/forms/${form.id}/responses/${resp.id}/ticket`, { project_id: projectId })).status).toBe(404);

    const t = await owner.api.post(`/forms/${form.id}/responses/${resp.id}/ticket`, { project_id: projectId });
    expect(t.status, JSON.stringify(t.body)).toBe(201);
    expect(t.body.item).toMatchObject({ title: "Bug report #1", form_id: form.id, reporter_id: owner.id });
    const again = await owner.api.post(`/forms/${form.id}/responses/${resp.id}/ticket`, { project_id: projectId });
    expect(again.status).toBe(409);

    const src = (await owner.api.get(`/items/${t.body.item.id}/form-source`)).body.source;
    expect(src).toMatchObject({ automatic: false, public_visitor: false });
    expect(src.submitted_by.user_id).toBe(member.id);
  });

  it("forms owners can't send tickets to projects where they can't create tickets", async () => {
    const form = (await outsider.api.post("/forms", {})).body.form;
    const r = await outsider.api.patch(`/forms/${form.id}`, { version: form.version, ticket_enabled: true, ticket_project_id: projectId });
    expect([400, 403]).toContain(r.status);
  });

  it("summary counts choices and ratings", async () => {
    const form = await newForm(owner);
    for (const [p, s] of [["High", 5], ["High", 3], ["Low", 4]] as const) {
      expect((await member.api.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "s", q3prio: p, q6stars: s, q5area: ["Web", "Mobile"] } })).status).toBe(201);
    }
    const s = await owner.api.get(`/forms/${form.id}/summary`);
    expect(s.status).toBe(200);
    expect(s.body.total).toBe(3);
    const prio = s.body.fields.find((f: any) => f.id === "q3prio");
    expect(prio.counts).toEqual([{ value: "Low", count: 1 }, { value: "High", count: 2 }, { value: "Urgent", count: 0 }]);
    const stars = s.body.fields.find((f: any) => f.id === "q6stars");
    expect(Number(stars.average)).toBe(4);
    expect(s.body.fields.find((f: any) => f.id === "q5area").counts[0]).toEqual({ value: "Web", count: 3 });
    expect((await member.api.get(`/forms/${form.id}/summary`)).status).toBe(404);
  });

  it("closed and trashed forms stop taking responses; the link stays the same", async () => {
    const form = await newForm(owner);
    const closed = await owner.api.patch(`/forms/${form.id}`, { version: form.version, accepting: false });
    expect(closed.body.form.slug).toBe(form.slug);
    expect((await member.api.post(`/public/forms/${form.slug}/submit`, { answers: { q1title: "late" } })).status).toBe(409);
    expect((await owner.api.del(`/forms/${form.id}`)).status).toBe(200);
    expect((await member.api.get(`/public/forms/${form.slug}`)).status).toBe(404);
    const lists = await owner.api.get("/forms");
    expect(lists.body.managed.find((f: any) => f.id === form.id).deleted_at).toBeTruthy();
    expect((await owner.api.post(`/forms/${form.id}`, { restore: true })).status).toBe(200);
  });

  it("only the form's creator and admins can trash and restore it", async () => {
    const wsAdmin = await user("admin", "ftrash");
    const form = await newForm(member);
    const denied = async () => {
      for (const u of [outsider, guest]) {
        expect((await u.api.del(`/forms/${form.id}`)).status).toBe(404);
        expect((await u.api.post(`/forms/${form.id}`, { restore: true })).status).toBe(404);
      }
      expect((await anon.del(`/forms/${form.id}`)).status).toBe(401);
      expect((await anon.post(`/forms/${form.id}`, { restore: true })).status).toBe(401);
    };
    const deletedAt = async () => (await admin.from("forms").select("deleted_at").eq("id", form.id).single()).data!.deleted_at;

    await denied();
    expect(await deletedAt()).toBeNull();
    for (const u of [member, wsAdmin, owner]) {
      expect((await u.api.del(`/forms/${form.id}`)).status).toBe(200);
      await denied();
      expect(await deletedAt()).toBeTruthy();
      const lists = (await outsider.api.get("/forms")).body;
      expect([...lists.managed, ...lists.shared].map((f: any) => f.id)).not.toContain(form.id);
      const back = await u.api.post(`/forms/${form.id}`, { restore: true });
      expect(back.status).toBe(200);
      expect(back.body.form).toMatchObject({ slug: form.slug, deleted_at: null, access: form.access, accepting: form.accepting });
    }
  });

  it("publishes a checkbox-only form after its title question changes type", async () => {
    const created = await owner.api.post("/forms", { title: "Checkbox form" });
    const form = created.body.form;
    const question = { id: "q1title", label: "What do you need?", type: "short_text" };
    const mapped = await owner.api.patch(`/forms/${form.id}`, {
      version: form.version, fields: [question], ticket_map: { title_field: question.id },
    });
    expect(mapped.status).toBe(200);
    const changed = await owner.api.patch(`/forms/${form.id}`, {
      version: mapped.body.form.version, fields: [{ ...question, type: "checkbox", options: ["Updates"] }],
    });
    expect(changed.status).toBe(200);
    expect(changed.body.form.ticket_map.title_field).toBeNull();
    const published = await owner.api.post(`/forms/${form.id}/publish`, { version: changed.body.form.version });
    expect(published.status).toBe(200);
    expect(published.body.form.fields[0].type).toBe("checkbox");
  });

  it("a new form is a draft until published; after that, edits wait for Publish changes", async () => {
    const c = await owner.api.post("/forms", { title: "Lunch order" });
    const form = c.body.form;
    expect(form.published_at).toBeNull();
    // Not published yet: nobody can fill it, but its manager gets a preview.
    expect((await member.api.get(`/public/forms/${form.slug}`)).status).toBe(404);
    expect((await member.api.post(`/public/forms/${form.slug}/submit`, { answers: {} })).status).toBe(404);
    const pre = await owner.api.get(`/public/forms/${form.slug}`);
    expect(pre.body.preview).toBe(true);
    expect(pre.body.published).toBe(false);
    // Before publishing, edits change the form itself.
    const e1 = await owner.api.patch(`/forms/${form.id}`, { version: form.version, fields });
    expect(e1.body.form.fields).toHaveLength(fields.length);
    expect(e1.body.form.draft).toBeNull();
    const pub = await owner.api.post(`/forms/${form.id}/publish`, { version: e1.body.form.version });
    expect(pub.status).toBe(200);
    expect(pub.body.form.published_at).toBeTruthy();
    expect((await owner.api.post(`/forms/${form.id}/publish`, { version: pub.body.form.version })).status).toBe(409);
    expect((await member.api.get(`/public/forms/${form.slug}`)).body.form.title).toBe("Lunch order");

    // After publishing, edits are saved as a draft: fillers still see the live version.
    const e2 = await owner.api.patch(`/forms/${form.id}`, { version: pub.body.form.version, title: "Team lunch", fields: fields.slice(1) });
    expect(e2.status).toBe(200);
    expect(e2.body.form.title).toBe("Lunch order");
    expect(e2.body.form.draft.title).toBe("Team lunch");
    expect(e2.body.form.fields).toHaveLength(fields.length);
    const filled = await member.api.get(`/public/forms/${form.slug}`);
    expect(filled.body.form.title).toBe("Lunch order");
    expect(filled.body.preview).toBeUndefined();
    const prev = await owner.api.get(`/public/forms/${form.slug}?preview=1`);
    expect(prev.body.form.title).toBe("Team lunch");
    expect(prev.body.form.accepting).toBe(false);
    // Settings still apply straight away.
    const s1 = await owner.api.patch(`/forms/${form.id}`, { version: e2.body.form.version, thank_you: "Thanks!" });
    expect(s1.body.form.thank_you).toBe("Thanks!");
    expect(s1.body.form.draft.title).toBe("Team lunch");

    // Discard goes back to the live version.
    const d = await owner.api.del(`/forms/${form.id}/draft`, { version: s1.body.form.version });
    expect(d.status).toBe(200);
    expect(d.body.form.draft).toBeNull();
    expect((await owner.api.del(`/forms/${form.id}/draft`, { version: d.body.form.version })).status).toBe(409);

    // Editing back to exactly the live version leaves nothing to publish.
    const e3 = await owner.api.patch(`/forms/${form.id}`, { version: d.body.form.version, title: "Team lunch" });
    const e4 = await owner.api.patch(`/forms/${form.id}`, { version: e3.body.form.version, title: "Lunch order" });
    expect(e4.body.form.draft).toBeNull();

    // Publish changes: the draft goes live, and a ticket field mapped to a removed question is unmapped.
    const m = await owner.api.patch(`/forms/${form.id}`, { version: e4.body.form.version, ticket_map: { title_field: "q1title" } });
    const e5 = await owner.api.patch(`/forms/${form.id}`, { version: m.body.form.version, title: "Team lunch", fields: fields.slice(1) });
    expect(e5.body.form.ticket_map.title_field).toBe("q1title");
    const live = await owner.api.post(`/forms/${form.id}/publish`, { version: e5.body.form.version });
    expect(live.body.form.title).toBe("Team lunch");
    expect(live.body.form.fields).toHaveLength(fields.length - 1);
    expect(live.body.form.draft).toBeNull();
    expect(live.body.form.ticket_map.title_field).toBeNull();
    expect((await member.api.get(`/public/forms/${form.slug}`)).body.form.title).toBe("Team lunch");
    // Only managers publish.
    expect((await member.api.post(`/forms/${form.id}/publish`, { version: live.body.form.version })).status).toBe(404);
  });

  it("only managers see and change a form", async () => {
    const form = await newForm(owner);
    expect((await member.api.get(`/forms/${form.id}`)).status).toBe(404);
    expect((await member.api.patch(`/forms/${form.id}`, { version: form.version, title: "Mine now" })).status).toBe(404);
    expect((await member.api.del(`/forms/${form.id}`)).status).toBe(404);
    const lists = await member.api.get("/forms");
    expect(lists.body.shared.map((f: any) => f.id)).toContain(form.id);
    expect(lists.body.managed.map((f: any) => f.id)).not.toContain(form.id);
  });
});
