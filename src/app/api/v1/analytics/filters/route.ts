import { route, must } from "@/lib/api/route";
import { FILTER_COLS, savedFilterBody } from "../_lib";

/** My saved analytics filters. */
export const GET = route({ auth: "member", perm: "dashboard.view" }, async ({ db }) => {
  const filters = must(await db.from("analytics_filters").select(FILTER_COLS).order("name"));
  return { filters };
});

/** Save a filter to use again. */
export const POST = route({ auth: "member", perm: "dashboard.view", body: savedFilterBody }, async ({ db, body, user }) => {
  const filter = must(
    await db.from("analytics_filters").insert({ owner_id: user.id, name: body.name, filter: body.filter as never }).select(FILTER_COLS).single(),
  );
  return Response.json({ filter }, { status: 201 });
});
