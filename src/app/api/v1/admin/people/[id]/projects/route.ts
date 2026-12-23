import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { badRequest, fromDbError, notFound } from "@/lib/api/errors";
import { version } from "@/lib/shared/schemas";
import { saveProfile } from "../../../_lib/save";

const params = z.object({ id: z.uuid() });

type Row = { project_id: string; role_id: string | null; role: string; roles: { name: string } | null };

/** Someone's project access and the projects they were added to directly (people who manage people). */
export const GET = route({ auth: "admin", perm: "people.manage", params }, async ({ db, params: p }) => {
  const person = must(await db.from("profiles").select("user_id,workspace_role,project_access,version").eq("user_id", p.id).single());
  const [projects, members] = await Promise.all([
    db.from("projects").select("id,key,name,visibility,color,icon").is("deleted_at", null).is("archived_at", null).order("name"),
    db.from("project_members").select("project_id,role_id,role,roles(name)").eq("user_id", p.id),
  ]);
  const mine = new Map((must(members) as unknown as Row[]).map((m) => [m.project_id, m]));
  return {
    person,
    projects: must(projects).map((x) => {
      const m = mine.get(x.id);
      return { ...x, added: !!m, role_id: m?.role_id ?? null, role_name: m?.roles?.name ?? null, project_admin: m?.role === "admin" };
    }),
  };
});

const body = z.object({
  version,
  project_access: z.enum(["all", "selected"]),
  /** With "selected": the projects they can open. Ones they aren't in yet get project_role_id (default Developer). */
  project_ids: z.array(z.uuid()).max(500).default([]),
  project_role_id: z.uuid().optional(),
});

/**
 * Set someone's project access. "all": every workspace project, now and later (private ones still
 * need adding). "selected": only the projects listed; they're added to new ones and removed from
 * the rest, except where they're a project admin.
 */
export const PUT = route({ auth: "admin", perm: "people.manage", params, body }, async ({ db, params: p, body: b }) => {
  const { data: target, error } = await db.from("profiles").select("workspace_role").eq("user_id", p.id).maybeSingle();
  if (error) throw fromDbError(error);
  if (!target) throw notFound("Person not found");
  const role: string = target.workspace_role;
  if (b.project_access === "selected" && role !== "member") {
    throw badRequest("Owners and admins see every project, and guests only see the projects they were added to.");
  }
  const person = await saveProfile(db, p.id, b.version, { project_access: b.project_access });
  if (b.project_access === "selected") {
    const want = new Set(b.project_ids);
    const current = must(await db.from("project_members").select("project_id,role").eq("user_id", p.id));
    const have = new Set(current.map((m) => m.project_id));
    const add = [...want].filter((id) => !have.has(id));
    const remove = current.filter((m) => !want.has(m.project_id) && m.role !== "admin").map((m) => m.project_id);
    if (add.length) {
      const { data: roles } = await db.from("roles").select("id,scope,base,key").eq("scope", "project");
      const role = roles?.find((r) => r.id === b.project_role_id) ?? roles?.find((r) => r.key === "developer");
      if (!role || role.base === "admin") throw badRequest("Pick a Developer- or Viewer-level project role");
      const ins = await db.from("project_members").insert(add.map((project_id) => ({ project_id, user_id: p.id, role: role.base as "member" | "viewer", role_id: role.id })));
      if (ins.error) throw fromDbError(ins.error);
    }
    if (remove.length) {
      const del = await db.from("project_members").delete().eq("user_id", p.id).in("project_id", remove);
      if (del.error) throw fromDbError(del.error);
    }
  }
  return { person: { ...person, project_access: b.project_access } };
});
