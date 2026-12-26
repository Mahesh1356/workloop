import { route, must } from "@/lib/api/route";

/**
 * Every priority of every project you can see, in each project's order. Small (about five
 * per project), so the browser loads it once and draws any ticket's priority from it.
 */
export const GET = route({}, async ({ db }) => {
  const items = must(
    await db.from("project_priorities").select("id,project_id,name,color,icon,level,position").order("project_id").order("position").order("created_at"),
  );
  return { items };
});
