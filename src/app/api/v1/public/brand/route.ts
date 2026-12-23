import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { route } from "@/lib/api/route";

/**
 * Branding for the sign-in pages: the workspace name and whether a logo is set.
 * Public, rate limited per IP. Reveals nothing else.
 */
export const GET = route({ auth: "public", limit: "public_doc" }, async ({ service }) => {
  const { data } = await service().from("workspace_settings").select("name,logo_path").eq("id", 1).maybeSingle();
  const logo = data?.logo_path ? createHash("sha256").update(data.logo_path).digest("hex").slice(0, 12) : null;
  return NextResponse.json(
    { name: data?.name ?? null, logo },
    { headers: { "Cache-Control": "public, max-age=300" } },
  );
});
