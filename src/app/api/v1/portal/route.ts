import { route, must } from "@/lib/api/route";

/** The caller's client-portal projects, and whether they only have portal access (guests sent to /portal). */
export const GET = route({}, async ({ db }) => {
  return must(await db.rpc("portal_projects"));
});
