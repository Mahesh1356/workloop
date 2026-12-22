import { z } from "zod";
import { route } from "@/lib/api/route";
import { notFound } from "@/lib/api/errors";
import { must } from "../../uploads/_lib/files";

const params = z.object({ id: z.uuid() });

/** One file of the media library, with where it is used. */
export const GET = route({ params }, async ({ db, user, params: p }) => {
  const admin = user.role === "owner" || user.role === "admin";
  const res = must(await db.rpc("media_list", { p: { id: p.id, scope: admin ? "all" : "mine", status: "all" } })) as {
    items: unknown[];
  };
  if (!res.items.length) throw notFound("File not found");
  return { file: res.items[0] };
});
