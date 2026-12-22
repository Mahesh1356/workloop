import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { checkRateLimit } from "@/lib/api/rate-limit";
import { createAnonClient } from "@/lib/server/supabase";
import { password } from "@/lib/shared/schemas";

const body = z.object({ current: z.string().min(1).max(128), password });

/** Change my password. The current password is checked first (same limits as sign-in). */
export const POST = route({ body }, async ({ db, body, user }) => {
  await checkRateLimit(db, "signin", `password:${user.id}`);
  if (body.current === body.password) throw new ApiError("bad_request", "Choose a new password that is different from the current one");
  const check = createAnonClient();
  const { error: authErr } = await check.auth.signInWithPassword({ email: user.email, password: body.current });
  if (authErr) throw new ApiError("bad_request", "Your current password is not correct");
  await check.auth.signOut({ scope: "local" }).catch(() => {});
  const { error } = await db.auth.updateUser({ password: body.password });
  if (error) throw new ApiError("bad_request", error.message);
  return { ok: true };
});
