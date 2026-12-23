import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";

const BUCKET = "workloop";

/**
 * The workspace logo for the sign-in pages. Public, rate limited per IP.
 * It only ever serves the one file saved as the workspace logo, through a
 * short-lived signed link, so no other stored file can be reached here.
 */
export const GET = route({ auth: "public", limit: "public_doc" }, async ({ service }) => {
  const db = service();
  const { data: ws } = await db.from("workspace_settings").select("logo_path").eq("id", 1).maybeSingle();
  if (!ws?.logo_path || !ws.logo_path.startsWith("pub/logo/")) throw new ApiError("not_found", "No logo");
  const { data, error } = await db.storage.from(BUCKET).createSignedUrl(ws.logo_path, 60 * 60);
  if (error || !data) throw new ApiError("not_found", "No logo");
  const res = NextResponse.redirect(data.signedUrl, 302);
  res.headers.set("Cache-Control", "public, max-age=1800");
  return res;
});
