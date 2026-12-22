import { route } from "@/lib/api/route";

export const POST = route({ auth: "optional", allowAal1: true }, async ({ db, query }) => {
  void query;
  await db.auth.signOut({ scope: "local" });
  return { ok: true };
});
