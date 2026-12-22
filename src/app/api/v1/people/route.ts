import { route, must } from "@/lib/api/route";

/** People I can see (guests see only people who share a project or space with them). */
export const GET = route({}, async ({ db }) => {
  const people = must(
    await db.from("profiles").select("user_id,display_name,email,avatar_path,workspace_role").is("deactivated_at", null).order("display_name"),
  );
  return { people };
});
