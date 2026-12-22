import { route, must } from "@/lib/api/route";

/** Everyone in the workspace with role, status, two-step and last sign-in (admins). */
export const GET = route({ auth: "admin" }, async ({ db }) => {
  const people = must(await db.rpc("admin_people"));
  return { people };
});
