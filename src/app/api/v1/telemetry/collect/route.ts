import { NextResponse, connection, type NextRequest } from "next/server";
import { createServiceClient } from "@/lib/server/supabase";
import { validateCollectorPayload } from "@/lib/server/telemetry";

/**
 * Telemetry collector (WL-55). Only active on the install that runs the
 * collector (WORKLOOP_TELEMETRY_COLLECTOR=1); everywhere else it 404s.
 * Accepts the allowlisted daily payload only — extra fields are dropped,
 * anything malformed is refused. Country comes from the platform header
 * (Vercel), never from the sender.
 */
export async function POST(req: NextRequest) {
  await connection();
  if (process.env.WORKLOOP_TELEMETRY_COLLECTOR !== "1") {
    return NextResponse.json({ error: { code: "not_found", message: "Not found" } }, { status: 404 });
  }
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: { code: "bad_request", message: "Body must be JSON" } }, { status: 400 });
  }
  const payload = validateCollectorPayload(raw);
  if (!payload) return NextResponse.json({ error: { code: "bad_request", message: "Invalid telemetry payload" } }, { status: 400 });
  const country = req.headers.get("x-vercel-ip-country")?.toUpperCase() ?? null;
  const db = createServiceClient();
  const { error } = await db.from("telemetry_reports").upsert(
    {
      installation_id: payload.installation_id,
      day: payload.day,
      version: payload.version,
      deployment: payload.deployment,
      member_count: payload.member_count,
      features: payload.features,
      country: country && /^[A-Z]{2}$/.test(country) ? country : null,
      received_at: new Date().toISOString(),
    },
    { onConflict: "installation_id,day" },
  );
  if (error) return NextResponse.json({ error: { code: "internal", message: "Could not store report" } }, { status: 500 });
  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
