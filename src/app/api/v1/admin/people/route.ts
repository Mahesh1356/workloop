import { route, must } from "@/lib/api/route";

/** Everyone in the workspace with role, status, two-step and last sign-in (people who manage people). */
export const GET = route({ auth: "admin", perm: "people.manage" }, async ({ db }) => {
  const [people, roles] = await Promise.all([db.rpc("admin_people"), db.from("profiles").select("user_id,role_id")]);
  const roleOf = new Map((must(roles) ?? []).map((r) => [r.user_id, r.role_id]));
  return { people: must(people).map((p) => ({ ...p, role_id: roleOf.get(p.user_id) ?? null })) };
});
