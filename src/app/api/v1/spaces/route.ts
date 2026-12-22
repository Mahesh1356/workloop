import { route, must } from "@/lib/api/route";

/** Docs spaces I can see, with my role. */
export const GET = route({}, async ({ db }) => {
  const spaces = must(await db.rpc("my_spaces"));
  return { spaces };
});
