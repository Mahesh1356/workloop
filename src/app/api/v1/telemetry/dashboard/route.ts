import { route } from "@/lib/api/route";
import { TELEMETRY_FEATURES } from "@/lib/server/telemetry";

/**
 * Internal telemetry dashboard data (admins, collector install only):
 * installs seen in the last 30 days, their members, countries and feature
 * adoption. Aggregates only — opted-in installs are a subset, not all users.
 */
export const GET = route({ auth: "admin" }, async ({ service }) => {
  if (process.env.WORKLOOP_TELEMETRY_COLLECTOR !== "1") return { collector: false };
  const since = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  const { data } = await service()
    .from("telemetry_reports")
    .select("installation_id,day,version,deployment,member_count,features,country")
    .gte("day", since)
    .order("day", { ascending: false })
    .limit(5000);
  const latest = new Map<string, NonNullable<typeof data>[number]>();
  for (const r of data ?? []) if (!latest.has(r.installation_id)) latest.set(r.installation_id, r);
  const installs = [...latest.values()];
  const countries: Record<string, number> = {};
  const adoption: Record<string, number> = {};
  for (const f of TELEMETRY_FEATURES) adoption[f] = 0;
  for (const r of installs) {
    if (r.country) countries[r.country] = (countries[r.country] ?? 0) + 1;
    const feats = (r.features ?? {}) as Record<string, number>;
    for (const f of TELEMETRY_FEATURES) if ((feats[f] ?? 0) > 0) adoption[f]++;
  }
  const pct = (n: number) => (installs.length ? Math.round((n / installs.length) * 100) : 0);
  return {
    collector: true,
    installs: installs.length,
    members: installs.reduce((s, r) => s + r.member_count, 0),
    countries,
    versions: installs.reduce<Record<string, number>>((m, r) => ((m[r.version] = (m[r.version] ?? 0) + 1), m), {}),
    feature_adoption_pct: Object.fromEntries(TELEMETRY_FEATURES.map((f) => [f, pct(adoption[f])])),
  };
});
