/** Fixtures shared by the integrations, portal and dashboard API tests. */
import { admin, createUser, uniqueKey, type Role, type TestUser } from "../helpers/users";

/** Sign-in is rate limited per IP and other suites run at the same time: clear the counter and retry. */
export async function user(role: Role, label: string = role): Promise<TestUser> {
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

export type Fixture = {
  id: string;
  key: string;
  statuses: Record<"todo" | "progress" | "review" | "done", string>;
  types: Record<"epic" | "task" | "sub", string>;
  next: number;
};

/** A private project with the default statuses/types, created with the admin client. */
export async function makeProject(ownerId: string, members: { user_id: string; role: "admin" | "member" | "viewer" }[] = [], prefix = "G"): Promise<Fixture> {
  const key = uniqueKey(prefix);
  const p = await admin
    .from("projects")
    .insert({ key, name: `Fixture ${key}`, visibility: "private", method: "scrum", created_by: ownerId, lead_id: ownerId })
    .select("id,key")
    .single();
  if (p.error) throw p.error;
  const pid = p.data.id;
  if (members.length) {
    const m = await admin.from("project_members").insert(members.map((x) => ({ project_id: pid, ...x })));
    if (m.error) throw m.error;
  }
  const st = await admin
    .from("statuses")
    .insert([
      { project_id: pid, name: "To do", category: "todo", position: 0 },
      { project_id: pid, name: "In progress", category: "in_progress", position: 1 },
      { project_id: pid, name: "In review", category: "in_progress", position: 2 },
      { project_id: pid, name: "Done", category: "done", position: 3 },
    ])
    .select("id,position");
  if (st.error) throw st.error;
  const ty = await admin
    .from("work_item_types")
    .insert([
      { project_id: pid, name: "Epic", level: "epic", position: 0, icon: "zap" },
      { project_id: pid, name: "Task", level: "standard", position: 1, icon: "square-check" },
      { project_id: pid, name: "Sub-task", level: "subtask", position: 2, icon: "git-branch" },
    ])
    .select("id,position");
  if (ty.error) throw ty.error;
  const s = (n: number) => st.data.find((x) => x.position === n)!.id;
  const t = (n: number) => ty.data.find((x) => x.position === n)!.id;
  return { id: pid, key, statuses: { todo: s(0), progress: s(1), review: s(2), done: s(3) }, types: { epic: t(0), task: t(1), sub: t(2) }, next: 1 };
}

export async function addItem(f: Fixture, reporterId: string, fields: Record<string, unknown> = {}) {
  const number = f.next++;
  const res = await admin
    .from("work_items")
    .insert({
      project_id: f.id, number, reporter_id: reporterId, type_id: f.types.task, status_id: f.statuses.todo,
      title: `Ticket ${number}`, rank: `a${String(number).padStart(4, "0")}`, ...fields,
    } as never)
    .select("id,number,status_id,completed_at")
    .single();
  if (res.error) throw res.error;
  return res.data as { id: string; number: number; status_id: string; completed_at: string | null };
}

export function utcDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return d.toISOString().slice(0, 10);
}
