import { beforeAll, describe, expect, it } from "vitest";
import { admin, createUser, makeApi, uniqueKey, type Role, type TestUser } from "../helpers/users";

type Roles = { owner: TestUser; admin: TestUser; member: TestUser; member2: TestUser; guest: TestUser; anon: ReturnType<typeof makeApi> };

/** Sign-in is rate limited per IP and other suites run at the same time: clear the counter and retry. */
async function user(role: Role, label: string = role): Promise<TestUser> {
  for (let i = 0; ; i++) {
    await admin.from("rate_limit_hits").delete().like("key", "signin:%");
    try {
      return await createUser(role, label);
    } catch (e) {
      if (i >= 5 || !String(e).includes("429")) throw e;
      await new Promise((res) => setTimeout(res, 300 * (i + 1)));
    }
  }
}

let r: Roles;
let viewer: TestUser;
let project: { id: string; key: string };
let statuses: Record<"todo" | "progress" | "review" | "done", string>;
let types: Record<"epic" | "story" | "task" | "sub", string>;
const items: { id: string; number: number; rank: string; version: number }[] = [];
const cpu: Record<string, string> = {};

function cpuOf(h: Headers) {
  return h.get("server-timing") ?? "";
}

async function setupProject(method: "scrum" | "kanban" = "scrum") {
  const key = uniqueKey("P");
  const p = await admin
    .from("projects")
    .insert({ key, name: `Planning ${key}`, visibility: "private", method, created_by: r.owner.id, lead_id: r.owner.id })
    .select("id,key")
    .single();
  if (p.error) throw p.error;
  const pid = p.data.id;
  const m = await admin.from("project_members").insert([
    { project_id: pid, user_id: r.member.id, role: "member" },
    { project_id: pid, user_id: viewer.id, role: "viewer" },
  ]);
  if (m.error) throw m.error;
  await admin.from("project_counters").insert({ project_id: pid, next_number: 100 });
  const st = await admin
    .from("statuses")
    .insert([
      { project_id: pid, name: "To do", category: "todo", position: 0, wip_limit: null },
      { project_id: pid, name: "In progress", category: "in_progress", position: 1, wip_limit: 2 },
      { project_id: pid, name: "In review", category: "in_progress", position: 2, wip_limit: null },
      { project_id: pid, name: "Done", category: "done", position: 3, wip_limit: null },
    ])
    .select("id,position");
  if (st.error) throw st.error;
  const byPos = (n: number) => st.data.find((s) => s.position === n)!.id;
  const ty = await admin
    .from("work_item_types")
    .insert([
      { project_id: pid, name: "Epic", level: "epic", position: 0, icon: "zap" },
      { project_id: pid, name: "Story", level: "standard", position: 1, icon: "bookmark" },
      { project_id: pid, name: "Task", level: "standard", position: 2, icon: "square-check" },
      { project_id: pid, name: "Sub-task", level: "subtask", position: 3, icon: "git-branch" },
    ])
    .select("id,position");
  if (ty.error) throw ty.error;
  const tyPos = (n: number) => ty.data.find((s) => s.position === n)!.id;
  return {
    project: p.data,
    statuses: { todo: byPos(0), progress: byPos(1), review: byPos(2), done: byPos(3) },
    types: { epic: tyPos(0), story: tyPos(1), task: tyPos(2), sub: tyPos(3) },
  };
}

let nextNumber = 1;
async function addItem(projectId: string, fields: Record<string, unknown>) {
  const res = await admin
    .from("work_items")
    .insert({ project_id: projectId, number: nextNumber++, reporter_id: r.member.id, type_id: types.task, status_id: statuses.todo, ...fields } as never)
    .select("id,number,rank,version")
    .single();
  if (res.error) throw res.error;
  return res.data as { id: string; number: number; rank: string; version: number };
}

async function boardOrder(api = r.member.api, query = "?sprint=all") {
  const b = await api.get(`/projects/${project.key}/board${query}`);
  expect(b.status).toBe(200);
  return b.body as { items: { id: string; status_id: string; rank: string; version: number }[] };
}

beforeAll(async () => {
  r = {
    owner: await user("owner"),
    admin: await user("admin"),
    member: await user("member"),
    member2: await user("member", "member2"),
    guest: await user("guest"),
    anon: makeApi(),
  };
  viewer = await user("member", "viewer");
  const s = await setupProject();
  project = s.project;
  statuses = s.statuses;
  types = s.types;
  // a0 < a1 < a2 < a3 < a4 (fractional-indexing keys)
  for (let i = 0; i < 5; i++) items.push(await addItem(project.id, { title: `Card ${i}`, rank: `a${i}`, story_points: i + 1 }));
  await addItem(project.id, { title: "Big epic", rank: "a5", type_id: types.epic });
});

describe("board", () => {
  it("returns statuses, types, items in rank order and project basics", async () => {
    const b = await r.member.api.get(`/projects/${project.key}/board?sprint=all`);
    cpu["GET board"] = cpuOf(b.headers);
    expect(b.status).toBe(200);
    expect(b.body.project.key).toBe(project.key);
    expect(b.body.project.method).toBe("scrum");
    expect(b.body.statuses.map((s: { name: string }) => s.name)).toEqual(["To do", "In progress", "In review", "Done"]);
    expect(b.body.statuses[1].wip_limit).toBe(2);
    expect(b.body.types).toHaveLength(4);
    // epics are not shown on the board
    expect(b.body.items.map((i: { title: string }) => i.title)).toEqual(["Card 0", "Card 1", "Card 2", "Card 3", "Card 4"]);
    expect(b.body.items[0].key).toBe(`${project.key}-${items[0]!.number}`);
    expect(b.body.status_counts[statuses.todo]).toBe(5);
  });

  it("names each card's parent ticket", async () => {
    const epic = await admin.from("work_items").select("id,number").eq("project_id", project.id).eq("title", "Big epic").single();
    if (epic.error) throw epic.error;
    await admin.from("work_items").update({ parent_id: epic.data.id }).eq("id", items[1]!.id);
    try {
      const b = await boardOrder();
      const cards = b.items as unknown as { id: string; parent: { id: string; key: string; title: string } | null }[];
      expect(cards.find((c) => c.id === items[1]!.id)!.parent).toEqual({ id: epic.data.id, key: `${project.key}-${epic.data.number}`, title: "Big epic" });
      expect(cards.find((c) => c.id === items[0]!.id)!.parent).toBeNull();
    } finally {
      // Changing the parent bumps the ticket's version: keep the copy later tests move with current.
      const back = await admin.from("work_items").update({ parent_id: null }).eq("id", items[1]!.id).select("version").single();
      if (back.error) throw back.error;
      items[1]!.version = back.data.version;
    }
  });

  it("defaults scrum boards to the active sprint (none yet -> empty)", async () => {
    const b = await r.member.api.get(`/projects/${project.key}/board`);
    expect(b.status).toBe(200);
    expect(b.body.scope).toBe("none");
    expect(b.body.items).toEqual([]);
  });

  it("filters in SQL (search, priority, blocked)", async () => {
    await admin.from("work_items").update({ priority: "high", is_blocked: true }).eq("id", items[2]!.id);
    const q = await r.member.api.get(`/projects/${project.key}/board?sprint=all&q=card%203`);
    expect(q.body.items.map((i: { title: string }) => i.title)).toEqual(["Card 3"]);
    const p = await r.member.api.get(`/projects/${project.key}/board?sprint=all&priority=high,urgent`);
    expect(p.body.items).toHaveLength(1);
    const bl = await r.member.api.get(`/projects/${project.key}/board?sprint=all&blocked=1`);
    expect(bl.body.items.map((i: { id: string }) => i.id)).toEqual([items[2]!.id]);
    const n = await r.member.api.get(`/projects/${project.key}/board?sprint=all&q=${project.key}-${items[4]!.number}`);
    expect(n.body.items.map((i: { id: string }) => i.id)).toEqual([items[4]!.id]);
    const bad = await r.member.api.get(`/projects/${project.key}/board?priority=nope`);
    expect(bad.status).toBe(400);
  });

  it("resolves an old key alias", async () => {
    const alias = uniqueKey("Q");
    await admin.from("project_key_aliases").insert({ key: alias, project_id: project.id });
    const b = await r.member.api.get(`/projects/${alias}/board?sprint=all`);
    expect(b.status).toBe(200);
    expect(b.body.project.key).toBe(project.key);
  });

  it("denies outsiders and signed-out callers", async () => {
    expect((await r.guest.api.get(`/projects/${project.key}/board`)).status).toBe(404);
    expect((await r.member2.api.get(`/projects/${project.key}/board`)).status).toBe(404); // private project
    expect((await r.anon.get(`/projects/${project.key}/board`)).status).toBe(401);
    expect((await viewer.api.get(`/projects/${project.key}/board`)).status).toBe(200);
    expect((await r.admin.api.get(`/projects/${project.key}/board`)).status).toBe(200);
  });
});

describe("move", () => {
  it("changes status and ranks between the two neighbours; order survives reload", async () => {
    // move Card 4 into In progress (empty column): status only
    const m1 = await r.member.api.post(`/items/${items[4]!.id}/move`, { version: items[4]!.version, status_id: statuses.progress });
    cpu["POST move"] = cpuOf(m1.headers);
    expect(m1.status).toBe(200);
    expect(m1.body.item.status_id).toBe(statuses.progress);
    items[4]!.version = m1.body.item.version;

    // move Card 0 between Card 2 and Card 3 in To do
    const m2 = await r.member.api.post(`/items/${items[0]!.id}/move`, {
      version: items[0]!.version,
      rank_before_id: items[2]!.id,
      rank_after_id: items[3]!.id,
    });
    expect(m2.status).toBe(200);
    expect(m2.body.item.rank > "a2" && m2.body.item.rank < "a3").toBe(true);
    items[0]!.version = m2.body.item.version;

    // move Card 1 to the top of In progress, above Card 4
    const m3 = await r.member.api.post(`/items/${items[1]!.id}/move`, {
      version: items[1]!.version,
      status_id: statuses.progress,
      rank_after_id: items[4]!.id,
    });
    expect(m3.status).toBe(200);
    items[1]!.version = m3.body.item.version;

    const b = await boardOrder();
    const col = (s: string) => b.items.filter((i) => i.status_id === s).map((i) => i.id);
    expect(col(statuses.todo)).toEqual([items[2]!.id, items[0]!.id, items[3]!.id]);
    expect(col(statuses.progress)).toEqual([items[1]!.id, items[4]!.id]);
    // global ranks stay unique
    const ranks = b.items.map((i) => i.rank);
    expect(new Set(ranks).size).toBe(ranks.length);
  });

  it("moves to the bottom of a list without colliding with other lists", async () => {
    const m = await r.member.api.post(`/items/${items[3]!.id}/move`, {
      version: items[3]!.version,
      status_id: statuses.review,
      rank_before_id: items[0]!.id,
    });
    expect(m.status).toBe(200);
    items[3]!.version = m.body.item.version;
    const b = await boardOrder();
    const ranks = b.items.map((i) => i.rank);
    expect(new Set(ranks).size).toBe(ranks.length);
  });

  it("returns 409 version_conflict on a stale version", async () => {
    const m = await r.member.api.post(`/items/${items[0]!.id}/move`, { version: items[0]!.version - 1, status_id: statuses.review });
    expect(m.status).toBe(409);
    expect(m.body.error.code).toBe("version_conflict");
    expect(m.body.error.details.current.id).toBe(items[0]!.id);
  });

  it("rejects a status of another project", async () => {
    const other = await setupProject();
    const m = await r.member.api.post(`/items/${items[0]!.id}/move`, { version: items[0]!.version, status_id: other.statuses.done });
    expect(m.status).toBe(400);
  });

  it("viewer gets 403, outsider 404, signed out 401", async () => {
    const body = { version: items[0]!.version, status_id: statuses.done };
    expect((await viewer.api.post(`/items/${items[0]!.id}/move`, body)).status).toBe(403);
    expect((await r.guest.api.post(`/items/${items[0]!.id}/move`, body)).status).toBe(404);
    expect((await r.anon.post(`/items/${items[0]!.id}/move`, body)).status).toBe(401);
  });
});

describe("sprints", () => {
  let s1: { id: string; version: number; name: string };
  let s2: { id: string; version: number; name: string };

  it("creates sprints with default names and dates", async () => {
    const c = await r.member.api.post(`/projects/${project.key}/sprints`, { capacity_points: 20 });
    expect(c.status).toBe(201);
    expect(c.body.sprint.name).toBe(`${project.key} Sprint 1`);
    expect(c.body.sprint.capacity_points).toBe(20);
    const start = c.body.sprint.start_at.slice(0, 10);
    const end = c.body.sprint.end_at.slice(0, 10);
    expect((Date.parse(end) - Date.parse(start)) / 86400000).toBe(13);
    s1 = c.body.sprint;
    const c2 = await r.member.api.post(`/projects/${project.key}/sprints`, { name: "Second", goal: "Ship" });
    expect(c2.status).toBe(201);
    // starts the day after the first one ends
    expect(Date.parse(c2.body.sprint.start_at) - Date.parse(c.body.sprint.end_at)).toBe(86400000);
    s2 = c2.body.sprint;
    const bad = await r.member.api.post(`/projects/${project.key}/sprints`, { start_date: "2027-01-10", end_date: "2027-01-01" });
    expect(bad.status).toBe(400);
    expect((await viewer.api.post(`/projects/${project.key}/sprints`, {})).status).toBe(403);
  });

  it("edits a sprint with a version check", async () => {
    const p = await r.member.api.patch(`/sprints/${s1.id}`, { version: s1.version, goal: "Finish onboarding" });
    expect(p.status).toBe(200);
    expect(p.body.sprint.goal).toBe("Finish onboarding");
    const stale = await r.member.api.patch(`/sprints/${s1.id}`, { version: s1.version, goal: "x" });
    expect(stale.status).toBe(409);
    s1 = p.body.sprint;
  });

  it("plans the backlog: bulk move to sprint, backlog shows totals", async () => {
    const mv = await r.member.api.post(`/projects/${project.key}/backlog/move-to-sprint`, {
      item_ids: [items[0]!.id, items[1]!.id, items[2]!.id],
      sprint_id: s1.id,
    });
    expect(mv.status).toBe(200);
    expect(mv.body.moved).toBe(3);
    const bl = await r.member.api.get(`/projects/${project.key}/backlog`);
    expect(bl.status).toBe(200);
    const box = bl.body.sprints.find((s: { id: string }) => s.id === s1.id);
    expect(box.items).toHaveLength(3);
    expect(box.points_total).toBe(1 + 2 + 3);
    expect(bl.body.backlog.map((i: { id: string }) => i.id)).toEqual([items[3]!.id, items[4]!.id]);
    expect((await viewer.api.post(`/projects/${project.key}/backlog/move-to-sprint`, { item_ids: [items[3]!.id], sprint_id: s1.id })).status).toBe(403);
    // refresh versions
    const b = await boardOrder();
    for (const it of items) it.version = b.items.find((x) => x.id === it.id)?.version ?? it.version;
  });

  it("moves between backlog and a sprint with the move endpoint", async () => {
    const m = await r.member.api.post(`/items/${items[3]!.id}/move`, { version: items[3]!.version, sprint_id: s2.id });
    expect(m.status).toBe(200);
    items[3]!.version = m.body.item.version;
    const back = await r.member.api.post(`/items/${items[3]!.id}/move`, { version: items[3]!.version, sprint_id: null });
    expect(back.status).toBe(200);
    expect(back.body.item.sprint_id).toBeNull();
    items[3]!.version = back.body.item.version;
  });

  it("starts one sprint; a second start is a friendly 409; viewer 403", async () => {
    expect((await viewer.api.post(`/sprints/${s1.id}/start`, {})).status).toBe(403);
    const st = await r.member.api.post(`/sprints/${s1.id}/start`, {});
    expect(st.status).toBe(200);
    expect(st.body.sprint.state).toBe("active");
    const again = await r.member.api.post(`/sprints/${s2.id}/start`, {});
    expect(again.status).toBe(409);
    expect(again.body.error.message).toMatch(/Complete/);
    const twice = await r.member.api.post(`/sprints/${s1.id}/start`, {});
    expect(twice.status).toBe(409);
    // the board now defaults to the active sprint
    const b = await r.member.api.get(`/projects/${project.key}/board`);
    expect(b.body.scope).toBe("sprint");
    expect(b.body.active_sprint.id).toBe(s1.id);
    expect(b.body.items).toHaveLength(3);
  });

  it("burndown returns snapshots, days with an ideal line and totals", async () => {
    const bd = await viewer.api.get(`/sprints/${s1.id}/burndown`);
    expect(bd.status).toBe(200);
    expect(bd.body.snapshots.length).toBeGreaterThanOrEqual(1);
    expect(bd.body.totals.points_total).toBe(6);
    expect(bd.body.days.length).toBeGreaterThanOrEqual(1);
    expect(bd.body.ideal.end).toBe(0);
    expect(Array.isArray(bd.body.velocity)).toBe(true);
    expect((await r.guest.api.get(`/sprints/${s1.id}/burndown`)).status).toBe(404);
  });

  it("completes a sprint with roll-over to the backlog", async () => {
    // finish Card 2
    const done = await r.member.api.post(`/items/${items[2]!.id}/move`, { version: items[2]!.version, status_id: statuses.done });
    expect(done.status).toBe(200);
    expect((await viewer.api.post(`/sprints/${s1.id}/complete`, { target: null })).status).toBe(403);
    const c = await r.member.api.post(`/sprints/${s1.id}/complete`, { target: null });
    expect(c.status).toBe(200);
    expect(c.body.sprint.state).toBe("closed");
    expect(c.body.moved).toBe(2);
    expect(c.body.done).toBe(1);
    const bl = await r.member.api.get(`/projects/${project.key}/backlog`);
    const ids = bl.body.backlog.map((i: { id: string }) => i.id);
    expect(ids).toContain(items[0]!.id);
    expect(ids).toContain(items[1]!.id);
    expect(ids).not.toContain(items[2]!.id);
    const list = await r.member.api.get(`/projects/${project.key}/sprints`);
    expect(list.status).toBe(200);
    expect(list.body.velocity).toHaveLength(1);
    expect(list.body.velocity[0].completed).toBe(3);
    expect(list.body.velocity[0].committed).toBe(6);
  });

  it("completes a sprint rolling over into a new sprint", async () => {
    await r.member.api.post(`/projects/${project.key}/backlog/move-to-sprint`, { item_ids: [items[0]!.id], sprint_id: s2.id });
    const st = await r.member.api.post(`/sprints/${s2.id}/start`, {});
    expect(st.status).toBe(200);
    const c = await r.member.api.post(`/sprints/${s2.id}/complete`, { target: "new" });
    expect(c.status).toBe(200);
    expect(c.body.moved).toBe(1);
    expect(c.body.target_sprint.state).toBe("planned");
    expect(c.body.target_sprint.name).toBe(`${project.key} Sprint 3`);
    const bl = await r.member.api.get(`/projects/${project.key}/backlog`);
    const box = bl.body.sprints.find((s: { id: string }) => s.id === c.body.target_sprint_id);
    expect(box.items.map((i: { id: string }) => i.id)).toEqual([items[0]!.id]);
    // a closed sprint can't take tickets
    const closed = await r.member.api.post(`/projects/${project.key}/backlog/move-to-sprint`, { item_ids: [items[1]!.id], sprint_id: s2.id });
    expect(closed.status).toBe(409);
  });

  it("deletes only planned sprints", async () => {
    const c = await r.member.api.post(`/projects/${project.key}/sprints`, {});
    expect((await viewer.api.del(`/sprints/${c.body.sprint.id}`)).status).toBe(403);
    expect((await r.member.api.del(`/sprints/${c.body.sprint.id}`)).status).toBe(200);
    expect((await r.member.api.del(`/sprints/${s1.id}`)).status).toBe(409);
  });
});

describe("milestones and epics", () => {
  let ms: { id: string; version: number };
  it("creates, lists with progress, edits and trashes", async () => {
    const c = await r.member.api.post(`/projects/${project.key}/milestones`, { name: "Beta", target_date: "2027-03-01" });
    expect(c.status).toBe(201);
    ms = c.body.milestone;
    expect((await viewer.api.post(`/projects/${project.key}/milestones`, { name: "Nope" })).status).toBe(403);
    expect((await r.member.api.post(`/projects/${project.key}/milestones`, { name: "" })).status).toBe(400);

    // link tickets: two done-able ones and an epic with a child
    const epic = await addItem(project.id, { title: "Onboarding epic", rank: "a7", type_id: types.epic, milestone_id: ms.id });
    await addItem(project.id, { title: "Child", rank: "a8", parent_id: epic.id, story_points: 5, status_id: statuses.done });
    await admin.from("work_items").update({ milestone_id: ms.id }).in("id", [items[2]!.id, items[4]!.id]);

    const list = await viewer.api.get(`/projects/${project.key}/milestones`);
    expect(list.status).toBe(200);
    const m = list.body.milestones.find((x: { id: string }) => x.id === ms.id);
    expect(m.target_date).toBe("2027-03-01");
    expect(m.total).toBe(3); // epic + 2 tickets
    expect(m.done).toBe(1); // Card 2 is done
    expect(m.points_done).toBe(3);
    expect(m.epics.map((e: { title: string }) => e.title)).toEqual(["Onboarding epic"]);

    const one = await viewer.api.get(`/milestones/${ms.id}`);
    expect(one.status).toBe(200);
    expect(one.body.tickets.done.map((t: { id: string }) => t.id)).toEqual([items[2]!.id]);
    expect(one.body.tickets.in_progress.map((t: { id: string }) => t.id)).toEqual([items[4]!.id]);
    expect(one.body.epic_rollups[0].children).toBe(1);
    expect(one.body.epic_rollups[0].points_done).toBe(5);

    const epics = await r.member.api.get(`/projects/${project.key}/epics`);
    expect(epics.status).toBe(200);
    const e = epics.body.epics.find((x: { title: string }) => x.title === "Onboarding epic");
    expect(e.children_done).toBe(1);

    const p = await r.member.api.patch(`/milestones/${ms.id}`, { version: ms.version, state: "done" });
    expect(p.status).toBe(200);
    expect(p.body.milestone.state).toBe("done");
    expect((await r.member.api.patch(`/milestones/${ms.id}`, { version: ms.version, name: "x" })).status).toBe(409);
    expect((await viewer.api.patch(`/milestones/${ms.id}`, { version: p.body.milestone.version, name: "x" })).status).toBe(403);
    expect((await viewer.api.del(`/milestones/${ms.id}`)).status).toBe(403);
    expect((await r.guest.api.get(`/milestones/${ms.id}`)).status).toBe(404);
    expect((await r.anon.get(`/milestones/${ms.id}`)).status).toBe(401);
    expect((await r.member.api.del(`/milestones/${ms.id}`)).status).toBe(200);
    expect((await r.member.api.get(`/milestones/${ms.id}`)).status).toBe(404);
  });
});

describe("kanban", () => {
  it("shows all items and hides done items finished more than 14 days ago", async () => {
    const k = await setupProject("kanban");
    const prev = { project, statuses, types };
    statuses = k.statuses;
    types = k.types;
    const a = await addItem(k.project.id, { title: "Open", rank: "a0" });
    const old = await addItem(k.project.id, { title: "Old done", rank: "a1", status_id: k.statuses.done });
    await addItem(k.project.id, { title: "New done", rank: "a2", status_id: k.statuses.done });
    const reclassified = await addItem(k.project.id, { title: "In a reclassified status", rank: "a3", status_id: k.statuses.review });
    await admin.from("work_items").update({ completed_at: new Date(Date.now() - 20 * 86400000).toISOString() }).eq("id", old.id);
    const changed = await admin.from("statuses").update({ category: "done" }).eq("id", k.statuses.review);
    expect(changed.error).toBeNull();
    const b = await r.member.api.get(`/projects/${k.project.key}/board`);
    expect(b.status).toBe(200);
    expect(b.body.scope).toBe("all");
    expect(b.body.items.map((i: { title: string }) => i.title)).toEqual(["Open", "New done", "In a reclassified status"]);
    expect(b.body.items).toContainEqual(expect.objectContaining({ id: reclassified.id, status_id: k.statuses.review, completed_at: null }));
    const bl = await r.member.api.get(`/projects/${k.project.key}/backlog`);
    expect(bl.body.sprints).toEqual([]);
    expect(bl.body.backlog.map((i: { id: string }) => i.id)).toEqual([a.id]);
    ({ project, statuses, types } = prev);
  });
});

describe("cpu", () => {
  it("reports Server-Timing", () => {
    console.log("[planning] Server-Timing", JSON.stringify(cpu));
    expect(cpu["GET board"]).toMatch(/cpu;dur=/);
    expect(cpu["POST move"]).toMatch(/cpu;dur=/);
  });
});
