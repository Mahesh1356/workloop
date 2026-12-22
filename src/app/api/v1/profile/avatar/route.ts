import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { got, readImageBody } from "../../admin/_lib/save";

const BUCKET = "workloop";

/** Upload my avatar: raw image body, up to 512 KB, stored under pub/avatars/<my id>/. */
export const PUT = route({ limit: "upload" }, async ({ db, req, user }) => {
  const img = await readImageBody(req, 512 * 1024);
  const before = got(await db.from("profiles").select("avatar_path").eq("user_id", user.id).single());
  const path = `pub/avatars/${user.id}/${crypto.randomUUID()}.${img.ext}`;
  const up = await db.storage.from(BUCKET).upload(path, img.bytes, { contentType: img.type, upsert: false });
  if (up.error) throw new ApiError("bad_request", `Could not store the picture: ${up.error.message}`);
  const { data, error } = await db.from("profiles").update({ avatar_path: path }).eq("user_id", user.id).select("avatar_path,version").single();
  if (error) {
    await db.storage.from(BUCKET).remove([path]);
    throw error;
  }
  if (before.avatar_path?.startsWith(`pub/avatars/${user.id}/`)) await db.storage.from(BUCKET).remove([before.avatar_path]);
  return { avatar_path: data.avatar_path, version: data.version };
});

/** Remove my avatar. */
export const DELETE = route({}, async ({ db, user }) => {
  const before = got(await db.from("profiles").select("avatar_path").eq("user_id", user.id).single());
  const { error } = await db.from("profiles").update({ avatar_path: null }).eq("user_id", user.id);
  if (error) throw error;
  if (before.avatar_path?.startsWith(`pub/avatars/${user.id}/`)) await db.storage.from(BUCKET).remove([before.avatar_path]);
  return { ok: true };
});
