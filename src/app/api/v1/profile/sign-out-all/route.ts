import { route } from "@/lib/api/route";

/** Sign out on every device, including this one. */
export const POST = route({ allowAal1: true }, async ({ db }) => {
  await db.auth.signOut({ scope: "global" });
  return { ok: true };
});
