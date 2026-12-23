import { route, must } from "@/lib/api/route";

/** Everyone in the workspace with role, status, two-step and last sign-in (people who manage people). */
export const GET = route({ auth: "admin", perm: "people.manage" }, async ({ db }) => {
  const [people, roles] = await Promise.all([db.rpc("admin_people"), db.from("profiles").select("user_id,role_id,project_access")]);
  const extra = new Map((must(roles) ?? []).map((r) => [r.user_id, r]));
  return {
    people: must(people).map((p) => ({ ...p, role_id: extra.get(p.user_id)?.role_id ?? null, project_access: extra.get(p.user_id)?.project_access ?? "all" })),
  };
});
