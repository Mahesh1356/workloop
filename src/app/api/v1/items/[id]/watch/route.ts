import { route, must } from "@/lib/api/route";
import { idParam } from "../../_lib/items";

/** Watch a ticket (anyone who can see it). */
export const POST = route({ usage: "ticket_watched", params: idParam }, async ({ db, params, user }) => {
  must(
    await db
      .from("watchers")
      .upsert({ work_item_id: params.id, user_id: user.id }, { onConflict: "work_item_id,user_id", ignoreDuplicates: true })
      .select("user_id"),
  );
  return { watching: true };
});

export const DELETE = route({ params: idParam }, async ({ db, params, user }) => {
  must(await db.from("watchers").delete().eq("work_item_id", params.id).eq("user_id", user.id).select("user_id"));
  return { watching: false };
});
