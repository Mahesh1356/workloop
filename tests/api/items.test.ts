/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { admin, createRoleSet, createUser, uniqueKey, type TestUser } from "../helpers/users";
import { PUBLISHABLE_KEY, SUPABASE_URL } from "../helpers/env";

type Roles = Awaited<ReturnType<typeof createRoleSet>>;

const doc = (text: string, mentionId?: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text },
        ...(mentionId ? [{ type: "mention", attrs: { id: mentionId, label: "someone", kind: "user" } }] : []),
      ],
    },
  ],
});

/** Create a project as a real user: the API if it exists, otherwise the create_project RPC with that user's session. */
async function createProject(u: TestUser, key: string, visibility: "workspace" | "private" = "workspace") {
  const viaApi = await u.api.post("/projects", { key, name: `Project ${key}`, visibility, method: "scrum" });
  if (viaApi.status === 201 || viaApi.status === 200) return (viaApi.body.project ?? viaApi.body) as { id: string; key: string };
  const sb = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const s = await sb.auth.signInWithPassword({ email: u.email, password: u.password });
  if (s.error) throw s.error;
  const r = await sb.rpc("create_project", { p: { key, name: `Project ${key}`, visibility, method: "scrum" } });
  if (r.error) throw r.error;
  return r.data as { id: string; key: string };
}

/** Sign-in is limited to 5 per IP per 15 minutes and every local test shares one IP: clear those counters first. */
async function resetSigninLimits() {
  await admin.from("rate_limit_hits").delete().like("key", "signin:%");
}

const cpu = (h: Headers) => Number(/cpu;dur=([\d.]+)/.exec(h.get("server-timing") ?? "")?.[1] ?? NaN);

describe("tickets API", () => {
  let r: Roles;
  let outsider: TestUser;
  let project: { id: string; key: string };
  let meta: any;
  let item1: any;
  let item2: any;
  const timings = { list: [] as number[], update: [] as number[], detail: [] as number[] };

  beforeAll(async () => {
    await resetSigninLimits();
    r = await createRoleSet();
    await resetSigninLimits();
    outsider = await createUser("guest", "outsider");
    project = await createProject(r.owner, uniqueKey("I"));
    // the guest is a viewer on this project; the outsider guest is not in it at all
    const pm = await admin.from("project_members").insert({ project_id: project.id, user_id: r.guest.id, role: "viewer" });
    if (pm.error) throw pm.error;
    const m = await r.member.api.get(`/projects/${project.key}/items/meta`);
    expect(m.status).toBe(200);
    meta = m.body;
  });

  it("returns project meta with statuses, types and my role", () => {
    expect(meta.project.key).toBe(project.key);
    expect(meta.project.my_role).toBe("member");
    expect(meta.statuses.length).toBeGreaterThan(2);
    expect(meta.types.map((t: any) => t.name)).toContain("Task");
  });

  it("creates tickets with defaults, labels and mention notifications", async () => {
    const lab = await r.member.api.post(`/projects/${project.key}/items/labels`, { name: "frontend" });
    expect(lab.status).toBe(201);
    meta.labels = [lab.body.label];

    const a = await r.member.api.post(`/projects/${project.key}/items`, {
      title: "Login page is slow",
      description: doc("Please look ", r.member2.id),
      priority: "high",
      label_ids: [lab.body.label.id],
      due_date: "2026-12-31",
    });
    expect(a.status).toBe(201);
    item1 = a.body.item;
    expect(item1.key).toBe(`${project.key}-1`);
    expect(item1.status_category).toBe("todo");
    expect(item1.type_id).toBe(meta.types.find((t: any) => t.name === "Task").id);
    expect(item1.label_ids).toEqual([lab.body.label.id]);
    expect(item1.rank).toBeTruthy();

    const b = await r.member.api.post(`/projects/${project.key}/items`, { title: "Fix signup email", assignee_id: r.member2.id });
    expect(b.status).toBe(201);
    item2 = b.body.item;
    expect(item2.number).toBe(2);
    expect(item2.rank > item1.rank).toBe(true);

    const sub = await r.member.api.post(`/projects/${project.key}/items`, { title: "Sub step", parent_id: item1.id });
    expect(sub.status).toBe(201);
    expect(sub.body.item.type_id).toBe(meta.types.find((t: any) => t.level === "subtask").id);

    const n = await r.member2.api.get("/notifications");
    expect(n.status).toBe(200);
    const kinds = n.body.notifications.map((x: any) => x.kind);
    expect(kinds).toContain("mentioned");
    expect(kinds).toContain("assigned");
    expect(n.body.notifications[0].project_key).toBe(project.key);
    expect(n.body.unread).toBeGreaterThanOrEqual(2);
  });

  it("validates input", async () => {
    const bad = await r.member.api.post(`/projects/${project.key}/items`, { title: "" });
    expect(bad.status).toBe(400);
    const badUrl = await r.member.api.post(`/projects/${project.key}/items`, { title: "x", pr_url: "javascript:alert(1)" });
    expect(badUrl.status).toBe(400);
  });

  it("lists with filters done in Postgres and answers 304 when unchanged", async () => {
    const all = await r.member.api.get(`/projects/${project.key}/items`);
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(3);
    expect(all.body.items.find((i: any) => i.id === item1.id).children).toBe(1);
    timings.list.push(cpu(all.headers));

    const todo = await r.member.api.get(`/projects/${project.key}/items?status=todo`);
    expect(todo.body.total).toBe(3);
    const mine = await r.member2.api.get(`/projects/${project.key}/items?assignee=me`);
    expect(mine.body.items.map((i: any) => i.id)).toEqual([item2.id]);
    const none = await r.member.api.get(`/projects/${project.key}/items?assignee=none&parent=none`);
    expect(none.body.items.map((i: any) => i.id)).toEqual([item1.id]);
    const byLabel = await r.member.api.get(`/projects/${project.key}/items?label=${meta.labels[0].id}`);
    expect(byLabel.body.items.map((i: any) => i.id)).toEqual([item1.id]);
    const high = await r.member.api.get(`/projects/${project.key}/items?priority=high,urgent`);
    expect(high.body.total).toBe(1);
    const q = await r.member.api.get(`/projects/${project.key}/items?q=logi`);
    expect(q.body.items.map((i: any) => i.id)).toEqual([item1.id]);
    const qKey = await r.member.api.get(`/projects/${project.key}/items?q=${project.key}-2`);
    expect(qKey.body.items.map((i: any) => i.id)).toEqual([item2.id]);
    const due = await r.member.api.get(`/projects/${project.key}/items?due_before=2027-01-01&due_after=2026-12-01`);
    expect(due.body.total).toBe(1);
    const sprintNone = await r.member.api.get(`/projects/${project.key}/items?sprint=none&status=${meta.statuses[0].id},done`);
    expect(sprintNone.body.total).toBe(3);
    const sorted = await r.member.api.get(`/projects/${project.key}/items?sort=number&dir=desc&limit=2`);
    expect(sorted.body.items.map((i: any) => i.number)).toEqual([3, 2]);
    expect(sorted.body.total).toBe(3);
    const badStatus = await r.member.api.get(`/projects/${project.key}/items?status=nope`);
    expect(badStatus.status).toBe(400);

    const etag = all.headers.get("etag");
    expect(etag).toBeTruthy();
    const again = await fetch(`http://localhost:3000/api/v1/projects/${project.key}/items`, { headers: { cookie: r.member.api.cookie, "if-none-match": etag! } });
    expect(again.status).toBe(304);
    for (let i = 0; i < 3; i++) timings.list.push(cpu((await r.member.api.get(`/projects/${project.key}/items?sort=priority`)).headers));
  });

  it("returns the full ticket", async () => {
    const d = await r.member.api.get(`/projects/${project.key}/items/1`);
    expect(d.status).toBe(200);
    timings.detail.push(cpu(d.headers));
    expect(d.body.item.id).toBe(item1.id);
    expect(d.body.item.description.type).toBe("doc");
    expect(d.body.subtasks).toHaveLength(1);
    expect(d.body.watchers.map((w: any) => w.user_id)).toContain(r.member.id);
    expect(d.body.watching).toBe(true);
    expect(d.body.activity.length).toBeGreaterThan(0);
    const missing = await r.member.api.get(`/projects/${project.key}/items/999`);
    expect(missing.status).toBe(404);
  });

  it("updates with versions and reports conflicts with the current row", async () => {
    const u = await r.member2.api.patch(`/items/${item1.id}`, { version: item1.version, title: "Login page is very slow", status_id: meta.statuses[1].id });
    expect(u.status).toBe(200);
    timings.update.push(cpu(u.headers));
    expect(u.body.item.version).toBe(item1.version + 1);
    expect(u.body.item.status_category).toBe("in_progress");

    const stale = await r.member.api.patch(`/items/${item1.id}`, { version: item1.version, priority: "low" });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("version_conflict");
    expect(stale.body.error.details.current.title).toBe("Login page is very slow");

    const labels = await r.member.api.patch(`/items/${item1.id}`, { version: u.body.item.version, label_ids: [] });
    expect(labels.status).toBe(200);
    expect(labels.body.item.label_ids).toEqual([]);
    expect(labels.body.item.version).toBe(u.body.item.version + 1);
    item1 = labels.body.item;
    for (let i = 0; i < 3; i++) {
      const p = await r.member.api.patch(`/items/${item1.id}`, { version: item1.version, story_points: i + 1 });
      expect(p.status).toBe(200);
      item1 = p.body.item;
      timings.update.push(cpu(p.headers));
    }
    const done = await r.member.api.patch(`/items/${item2.id}`, { version: item2.version, status_id: meta.statuses.find((s: any) => s.category === "done").id });
    expect(done.body.item.completed_at).toBeTruthy();
    item2 = done.body.item;
    const notDone = await r.member.api.get(`/projects/${project.key}/items?include_done=0`);
    expect(notDone.body.items.map((i: any) => i.id)).not.toContain(item2.id);
  });

  it("bulk edits selected tickets", async () => {
    const b = await r.member.api.post(`/items/bulk`, { ids: [item1.id, item2.id], set: { priority: "urgent" }, labels_add: [meta.labels[0].id] });
    expect(b.status).toBe(200);
    expect(b.body.updated).toBe(2);
    const l = await r.member.api.get(`/projects/${project.key}/items?priority=urgent&label=${meta.labels[0].id}`);
    expect(l.body.total).toBe(2);
    const rm = await r.member.api.post(`/items/bulk`, { ids: [item1.id, item2.id], labels_remove: [meta.labels[0].id] });
    expect(rm.status).toBe(200);
    const viewerBulk = await r.guest.api.post(`/items/bulk`, { ids: [item1.id], set: { priority: "low" } });
    expect(viewerBulk.status).toBe(403);
  });

  it("trashes and restores with the right roles", async () => {
    const other = await r.member2.api.del(`/items/${item1.id}`);
    expect(other.status).toBe(403);
    const before = new Date(Date.now() - 1000).toISOString();
    const own = await r.member.api.del(`/items/${item1.id}`);
    expect(own.status).toBe(200);
    const list = await r.member.api.get(`/projects/${project.key}/items`);
    expect(list.body.items.map((i: any) => i.id)).not.toContain(item1.id);
    const delta = await r.member.api.get(`/projects/${project.key}/items?updated_since=${encodeURIComponent(before)}`);
    const tomb = delta.body.items.find((i: any) => i.id === item1.id);
    expect(tomb?.deleted_at).toBeTruthy();
    const memberRestore = await r.member2.api.post(`/items/${item1.id}/restore`);
    expect(memberRestore.status).toBe(403);
    const restore = await r.owner.api.post(`/items/${item1.id}/restore`);
    expect(restore.status).toBe(200);
    expect(restore.body.item.deleted_at).toBeNull();
    item1 = restore.body.item;
  });

  it("comments: viewers can comment, authors edit and delete their own", async () => {
    const c = await r.guest.api.post(`/items/${item1.id}/comments`, { body: doc("Looks good to me ", r.member.id) });
    expect(c.status).toBe(201);
    expect(c.body.comment.author.user_id).toBe(r.guest.id);
    const mention = await r.member.api.get("/notifications?unread=1");
    expect(mention.body.notifications.some((n: any) => n.kind === "mentioned" && n.entity_id === item1.id)).toBe(true);

    const notMine = await r.member.api.patch(`/comments/${c.body.comment.id}`, { body: doc("hijack"), version: c.body.comment.version });
    expect(notMine.status).toBe(403);
    const edit = await r.guest.api.patch(`/comments/${c.body.comment.id}`, { body: doc("Edited"), version: c.body.comment.version });
    expect(edit.status).toBe(200);
    expect(edit.body.comment.edited_at).toBeTruthy();
    const empty = await r.member.api.post(`/items/${item1.id}/comments`, { body: { type: "doc", content: [] } });
    expect(empty.status).toBe(400);

    const viewerEdit = await r.guest.api.patch(`/items/${item1.id}`, { version: item1.version, title: "viewer edit" });
    expect(viewerEdit.status).toBe(403);
    const viewerCreate = await r.guest.api.post(`/projects/${project.key}/items`, { title: "viewer ticket" });
    expect(viewerCreate.status).toBe(403);

    const delOther = await r.member2.api.del(`/comments/${c.body.comment.id}`);
    expect(delOther.status).toBe(403);
    const del = await r.guest.api.del(`/comments/${c.body.comment.id}`);
    expect(del.status).toBe(200);
    const d = await r.member.api.get(`/projects/${project.key}/items/1`);
    expect(d.body.comments.find((x: any) => x.id === c.body.comment.id)).toBeUndefined();
  });

  it("WL-15: replies stay on the ticket, one level deep, and never answer a deleted comment", async () => {
    const top = await r.member.api.post(`/items/${item1.id}/comments`, { body: doc("Can we ship this?") });
    expect(top.status).toBe(201);
    expect(top.body.comment.parent_id).toBeNull();

    // Viewers can reply too.
    const reply = await r.guest.api.post(`/items/${item1.id}/comments`, { body: doc("Yes"), parent_id: top.body.comment.id });
    expect(reply.status).toBe(201);
    expect(reply.body.comment.parent_id).toBe(top.body.comment.id);

    // A reply to a reply joins the same thread.
    const nested = await r.member2.api.post(`/items/${item1.id}/comments`, { body: doc("Agreed"), parent_id: reply.body.comment.id });
    expect(nested.status).toBe(201);
    expect(nested.body.comment.parent_id).toBe(top.body.comment.id);
    // …and remembers which reply it answered, so the app can quote it.
    expect(nested.body.comment.reply_to_id).toBe(reply.body.comment.id);
    expect(reply.body.comment.reply_to_id).toBe(top.body.comment.id);

    const d = await r.member.api.get(`/projects/${project.key}/items/1`);
    expect(d.body.comments.filter((x: any) => x.parent_id === top.body.comment.id).map((x: any) => x.id)).toEqual([reply.body.comment.id, nested.body.comment.id]);

    // Not on another ticket, and not under a deleted comment.
    const other = await r.member.api.post(`/items/${item2.id}/comments`, { body: doc("Wrong place"), parent_id: top.body.comment.id });
    expect(other.status).toBe(400);
    const gone = await r.member.api.post(`/items/${item1.id}/comments`, { body: doc("Soon gone") });
    expect((await r.member.api.del(`/comments/${gone.body.comment.id}`)).status).toBe(200);
    const late = await r.member.api.post(`/items/${item1.id}/comments`, { body: doc("Too late"), parent_id: gone.body.comment.id });
    expect(late.status).toBe(400);
  });

  it("links tickets both ways and removes links", async () => {
    const l = await r.member.api.post(`/items/${item1.id}/links`, { kind: "blocks", target_key: `${project.key}-2` });
    expect(l.status).toBe(201);
    const dup = await r.member.api.post(`/items/${item1.id}/links`, { kind: "blocks", target_id: item2.id });
    expect(dup.status).toBe(409);
    const self = await r.member.api.post(`/items/${item1.id}/links`, { kind: "relates", target_id: item1.id });
    expect(self.status).toBe(400);
    const d2 = await r.member.api.get(`/projects/${project.key}/items/2`);
    const link = d2.body.links.find((x: any) => x.item.id === item1.id);
    expect(link.kind).toBe("blocked_by");
    const d1 = await r.member.api.get(`/projects/${project.key}/items/1`);
    expect(d1.body.links.find((x: any) => x.item.id === item2.id).kind).toBe("blocks");
    const viewerLink = await r.guest.api.post(`/items/${item1.id}/links`, { kind: "relates", target_id: item2.id });
    expect(viewerLink.status).toBe(403);
    const rm = await r.member.api.del(`/items/${item1.id}/links?link_id=${l.body.link.id}`);
    expect(rm.status).toBe(200);
  });

  it("watch and unwatch", async () => {
    const w = await r.guest.api.post(`/items/${item2.id}/watch`);
    expect(w.status).toBe(200);
    let d = await r.guest.api.get(`/projects/${project.key}/items/2`);
    expect(d.body.watching).toBe(true);
    const u = await r.guest.api.del(`/items/${item2.id}/watch`);
    expect(u.status).toBe(200);
    d = await r.guest.api.get(`/projects/${project.key}/items/2`);
    expect(d.body.watching).toBe(false);
  });

  it("my work and inbox", async () => {
    const p = await r.member.api.patch(`/items/${item1.id}`, { version: item1.version, assignee_id: r.member.id });
    expect(p.status).toBe(200);
    item1 = p.body.item;
    const mw = await r.member.api.get("/my-work");
    expect(mw.status).toBe(200);
    const row = mw.body.items.find((i: any) => i.id === item1.id);
    expect(row.project_name).toBe(`Project ${project.key}`);
    expect(mw.body.items.find((i: any) => i.id === item2.id)).toBeUndefined();

    const n = await r.member2.api.get("/notifications?limit=1");
    expect(n.body.notifications).toHaveLength(1);
    expect(n.body.has_more).toBe(true);
    const one = await r.member2.api.post("/notifications/read", { ids: [n.body.notifications[0].id] });
    expect(one.body.updated).toBe(1);
    const all = await r.member2.api.post("/notifications/read", { all: true });
    expect(all.status).toBe(200);
    const after = await r.member2.api.get("/notifications");
    expect(after.body.unread).toBe(0);
  });

  it("activity pages for a ticket", async () => {
    const a = await r.member.api.get(`/items/${item1.id}/activity?limit=2`);
    expect(a.status).toBe(200);
    expect(a.body.activity).toHaveLength(2);
    expect(a.body.has_more).toBe(true);
    const older = await r.member.api.get(`/items/${item1.id}/activity?limit=2&before=${encodeURIComponent(a.body.activity[1].created_at)}`);
    expect(older.body.activity[0].created_at <= a.body.activity[1].created_at).toBe(true);
  });

  it("saved views: personal and shared", async () => {
    const v = await r.member.api.post(`/projects/${project.key}/views`, { name: "My urgent", filters: { priority: ["urgent"] }, columns: ["key", "title"] });
    expect(v.status).toBe(201);
    const s = await r.member.api.post(`/projects/${project.key}/views`, { name: "Team bugs", shared: true });
    expect(s.status).toBe(201);
    const other = await r.member2.api.get(`/projects/${project.key}/views`);
    expect(other.body.views.map((x: any) => x.name)).toEqual(["Team bugs"]);
    const editOther = await r.member2.api.patch(`/projects/${project.key}/views/${s.body.view.id}`, { version: 1, name: "x" });
    expect(editOther.status).toBe(403);
    const edit = await r.member.api.patch(`/projects/${project.key}/views/${v.body.view.id}`, { version: 1, name: "Urgent only" });
    expect(edit.status).toBe(200);
    expect(edit.body.view.version).toBe(2);
    const del = await r.member.api.del(`/projects/${project.key}/views/${v.body.view.id}`);
    expect(del.status).toBe(200);
  });

  it("denies people outside the project and signed-out callers", async () => {
    expect((await outsider.api.get(`/projects/${project.key}/items`)).status).toBe(404);
    expect((await outsider.api.get(`/projects/${project.key}/items/1`)).status).toBe(404);
    expect((await outsider.api.patch(`/items/${item1.id}`, { version: item1.version, title: "x" })).status).toBe(404);
    expect((await outsider.api.post(`/items/${item1.id}/comments`, { body: doc("hi") })).status).toBe(403);
    expect((await outsider.api.get("/my-work")).body.items).toEqual([]);
    expect((await r.anon.get(`/projects/${project.key}/items`)).status).toBe(401);
    expect((await r.anon.patch(`/items/${item1.id}`, { version: 1, title: "x" })).status).toBe(401);
    expect((await r.anon.get(`/notifications`)).status).toBe(401);
  });

  it("keeps tables and images in descriptions and comments, and finds text in table cells", async () => {
    const cell = (type: string, text: string) => ({ type, content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    const rich = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Browsers checked:" }] },
        {
          type: "table",
          content: [
            { type: "tableRow", content: [cell("tableHeader", "Browser"), cell("tableHeader", "Result")] },
            { type: "tableRow", content: [cell("tableCell", "Safari"), cell("tableCell", "zebracrossing")] },
          ],
        },
        { type: "image", attrs: { src: "/api/v1/files/00000000-0000-0000-0000-000000000000", alt: "shot.png", fileId: null } },
      ],
    };
    const c = await r.member.api.post(`/projects/${project.key}/items`, { title: "Table in the description", description: rich });
    expect(c.status).toBe(201);
    const d = await r.member.api.get(`/projects/${project.key}/items/${c.body.item.number}`);
    expect(d.status).toBe(200);
    expect(d.body.item.description).toEqual(rich);

    const found = await r.member.api.get(`/projects/${project.key}/items?q=zebracrossing`);
    expect(found.status).toBe(200);
    expect(found.body.items.map((i: any) => i.id)).toContain(c.body.item.id);

    const cm = await r.member.api.post(`/items/${c.body.item.id}/comments`, { body: rich });
    expect(cm.status).toBe(201);
    expect(cm.body.comment.body).toEqual(rich);
  });

  it("reports CPU time", () => {
    const avg = (a: number[]) => (a.reduce((s, x) => s + x, 0) / a.length).toFixed(2);
    console.log(`[cpu] list avg ${avg(timings.list)} ms (n=${timings.list.length}), update avg ${avg(timings.update)} ms (n=${timings.update.length}), detail ${avg(timings.detail)} ms`);
    expect(timings.list.every((x) => Number.isFinite(x))).toBe(true);
  });
});
