import { NextResponse, connection } from "next/server";
import { missingEnv } from "@/lib/server/env";
import { createServiceClient } from "@/lib/server/supabase";

/** First-run status. Public, reveals only booleans and missing variable names. */
export async function GET() {
  await connection();
  const missing = missingEnv();
  if (missing.length) return NextResponse.json({ configured: false, missing, hasOwner: false, onboarded: false, database: false });
  const db = createServiceClient();
  const [owners, settings] = await Promise.all([
    db.from("profiles").select("user_id", { head: true, count: "exact" }).eq("workspace_role", "owner"),
    db.from("workspace_settings").select("onboarded,name").eq("id", 1).maybeSingle(),
  ]);
  const database = !owners.error && !settings.error;
  return NextResponse.json(
    {
      configured: true,
      missing: [],
      database,
      databaseError: database ? undefined : "Database migrations have not run. Check the build logs.",
      hasOwner: (owners.count ?? 0) > 0,
      onboarded: !!settings.data?.onboarded,
      workspaceName: settings.data?.name ?? null,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
