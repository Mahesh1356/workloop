import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { route } from "@/lib/api/route";
import { env } from "@/lib/server/env";
import { minAppVersion } from "@/lib/server/app-auth";
import pkg from "../../../../../../package.json";

/**
 * What the phone app needs to know before sign-in: that this is a Workloop
 * server, its version, the oldest app version it works with, the workspace
 * name and logo, and which features are on. Public, cached for a minute,
 * rate limited per IP. Reveals nothing private. Version + workspace name
 * disclosure is a conscious decision (WL-71, docs/SECURITY.md): the app
 * cannot check compatibility or show which workspace you are joining
 * before sign-in without them.
 */
export const GET = route({ auth: "public", limit: "public_doc" }, async ({ service }) => {
  const { data } = await service().from("workspace_settings").select("name,logo_path").eq("id", 1).maybeSingle();
  const logo = data?.logo_path ? createHash("sha256").update(data.logo_path).digest("hex").slice(0, 12) : null;
  return NextResponse.json(
    {
      product: "workloop",
      version: process.env.NEXT_PUBLIC_WORKLOOP_VERSION || pkg.version,
      minAppVersion: minAppVersion(),
      workspaceName: data?.name ?? null,
      /** A hash when a logo is set; the image is at /api/v1/public/brand/logo. */
      logo,
      signIn: { password: true, appTokens: true, sso: [] as string[] },
      features: {
        /** Live doc editing and live notifications (needs SUPABASE_JWT_SECRET on the server). */
        live: !!env.supabaseJwtSecret,
        /** Phone push alerts (not built yet). */
        push: false,
        /** POST /api/v1/docs/{id}/content: save a page's text without Yjs. */
        docContent: true,
        /** POST /api/v1/auth/app/web-session and /app/docs/{id}/edit: the web's editor in the app. */
        webEditor: true,
      },
    },
    { headers: { "Cache-Control": "public, max-age=60" } },
  );
});
