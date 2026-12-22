import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { got, readImageBody } from "../../admin/_lib/save";

const BUCKET = "workloop";

/** The workspace logo: redirects to a short-lived signed link (anyone signed in). */
export const GET = route({}, async ({ db }) => {
  const ws = got(await db.from("workspace_settings").select("logo_path").eq("id", 1).single());
  if (!ws.logo_path) throw new ApiError("not_found", "No logo");
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(ws.logo_path, 60 * 60);
  if (error || !data) throw new ApiError("not_found", "No logo");
  const res = NextResponse.redirect(data.signedUrl, 302);
  res.headers.set("Cache-Control", "private, max-age=1800");
  return res;
});

/** Upload a new logo (admins): raw image body, up to 512 KB, stored under pub/logo/. */
export const PUT = route({ auth: "admin" }, async ({ db, req }) => {
  const img = await readImageBody(req, 512 * 1024);
  const ws = got(await db.from("workspace_settings").select("logo_path,version").eq("id", 1).single());
  const path = `pub/logo/${crypto.randomUUID()}.${img.ext}`;
  const up = await db.storage.from(BUCKET).upload(path, img.bytes, { contentType: img.type, upsert: false });
  if (up.error) throw new ApiError("bad_request", `Could not store the logo: ${up.error.message}`);
  const { data, error } = await db.from("workspace_settings").update({ logo_path: path }).eq("id", 1).select("logo_path,version").single();
  if (error) {
    await db.storage.from(BUCKET).remove([path]);
    throw error;
  }
  if (ws.logo_path && ws.logo_path !== path) await db.storage.from(BUCKET).remove([ws.logo_path]);
  return { logo_path: data.logo_path, version: data.version };
});

/** Remove the logo (admins). */
export const DELETE = route({ auth: "admin" }, async ({ db }) => {
  const ws = got(await db.from("workspace_settings").select("logo_path").eq("id", 1).single());
  const { error } = await db.from("workspace_settings").update({ logo_path: null }).eq("id", 1);
  if (error) throw error;
  if (ws.logo_path) await db.storage.from(BUCKET).remove([ws.logo_path]);
  return { ok: true };
});
