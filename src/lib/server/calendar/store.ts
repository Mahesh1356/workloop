import "server-only";
import { createServiceClient } from "@/lib/server/supabase";
import { seal, unseal } from "@/lib/server/seal";
import { CALENDAR_PROVIDERS, MEETING_PROVIDERS, PROVIDER_NAME, type CalendarProvider, type MeetingProvider } from "@/lib/shared/meetings";
import { COMPANY, MeetingError, refreshTokens, type AppCredentials, type Tokens } from "./providers";

/** Server only: nothing here may be sent to the browser as it is (secrets and tokens). */
export function open<T>(sealed: string | null | undefined): T | null {
  if (!sealed) return null;
  try {
    return JSON.parse(unseal(sealed)) as T;
  } catch {
    return null; // WORKLOOP_SECRET changed: it has to be entered or connected again
  }
}

/** Google Workspace company-wide access: a service account with domain-wide delegation. */
export type ServiceAccount = { client_email: string; private_key: string };

export type CalendarApp = {
  provider: MeetingProvider;
  enabled: boolean;
  client_id: string | null;
  tenant_id: string | null;
  secret: string | null;
  version: number;
  /** Company-wide access is on (Microsoft: an admin approved it; Google: a service account is saved). */
  org_enabled: boolean;
  service_account: ServiceAccount | null;
  /** Google Workspace: the company's email domains. */
  org_domains: string[];
};

export const splitDomains = (s: string | null | undefined) =>
  (s ?? "")
    .split(/[\s,]+/)
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);

export async function loadApps(): Promise<CalendarApp[]> {
  const { data, error } = await createServiceClient().from("calendar_apps").select("*");
  if (error) throw error;
  return MEETING_PROVIDERS.map((provider) => {
    const r = data.find((x) => x.provider === provider);
    return {
      provider,
      enabled: r?.enabled ?? false,
      client_id: r?.client_id ?? null,
      tenant_id: r?.tenant_id ?? null,
      secret: open<string>(r?.sealed_secret),
      version: r?.version ?? 0,
      org_enabled: r?.org_enabled ?? false,
      service_account: open<ServiceAccount>(r?.sealed_org),
      org_domains: splitDomains(r?.org_domains),
    };
  });
}

/** Save an app's settings. False when someone else saved first. `serviceAccount: null` removes a saved key. */
export async function saveApp(app: CalendarApp, secret: string | undefined, userId: string, serviceAccount?: ServiceAccount | null): Promise<boolean> {
  const svc = createServiceClient();
  const row = {
    enabled: app.enabled,
    client_id: app.client_id,
    tenant_id: app.tenant_id,
    org_enabled: app.org_enabled,
    org_domains: app.org_domains.join(", ") || null,
    ...(secret ? { sealed_secret: seal(JSON.stringify(secret)) } : {}),
    ...(serviceAccount !== undefined ? { sealed_org: serviceAccount ? seal(JSON.stringify(serviceAccount)) : null } : {}),
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
  if (app.version === 0) {
    const { error } = await svc.from("calendar_apps").insert({ provider: app.provider, ...row });
    if (error?.code === "23505") return false;
    if (error) throw error;
    return true;
  }
  const { data, error } = await svc
    .from("calendar_apps")
    .update({ ...row, version: app.version + 1 })
    .eq("provider", app.provider)
    .eq("version", app.version)
    .select("provider");
  if (error) throw error;
  return data.length > 0;
}

export const usable = (a: CalendarApp) => a.enabled && !!a.client_id && !!a.secret;

/** Company-wide access that can read this person's calendar, if the admin turned it on. */
export function orgCovers(a: CalendarApp, email: string): boolean {
  if (!usable(a) || !a.org_enabled) return false;
  if (a.provider === "microsoft") return !!a.tenant_id;
  if (a.provider === "google") return !!a.service_account && a.org_domains.includes(email.split("@")[1]?.toLowerCase() ?? "");
  return false;
}

/** Which providers people can use, which they connected, and how their calendar shows. */
export async function calendarState(userId: string) {
  const svc = createServiceClient();
  const [apps, mine, me, sync] = await Promise.all([
    loadApps(),
    svc.from("calendar_connections").select("provider,email,status,can_read").eq("user_id", userId),
    svc.from("profiles").select("email").eq("user_id", userId).single(),
    svc.from("calendar_sync").select("provider,source,synced_at,error").eq("user_id", userId),
  ]);
  if (mine.error) throw mine.error;
  if (me.error) throw me.error;
  if (sync.error) throw sync.error;
  return {
    providers: apps.map((a) => {
      const c = mine.data.find((x) => x.provider === a.provider);
      const s = sync.data.find((x) => x.provider === a.provider);
      const calendar = (CALENDAR_PROVIDERS as readonly string[]).includes(a.provider);
      return {
        provider: a.provider,
        available: usable(a),
        connected: c ? { email: c.email, expired: c.status !== "ok", can_read: c.can_read } : null,
        /** Whose access shows my meetings on the Calendar: the company's, my own, or none yet. */
        calendar: !calendar ? null : orgCovers(a, me.data.email) ? "org" : c && c.status === "ok" && c.can_read && usable(a) ? "personal" : null,
        synced_at: s?.synced_at ?? null,
        sync_error: s?.error ?? null,
      };
    }),
  };
}

export async function appCredentials(provider: MeetingProvider): Promise<AppCredentials> {
  const a = (await loadApps()).find((x) => x.provider === provider)!;
  if (!usable(a)) throw new MeetingError(`${PROVIDER_NAME[provider]} isn't turned on in Workloop. An admin can do that in Settings › Meetings.`);
  return { clientId: a.client_id!, clientSecret: a.secret!, tenantId: a.tenant_id };
}

export async function saveConnection(userId: string, provider: MeetingProvider, email: string, tokens: Tokens, canRead: boolean) {
  const { error } = await createServiceClient()
    .from("calendar_connections")
    .upsert(
      { user_id: userId, provider, email, sealed: seal(JSON.stringify(tokens)), status: "ok", can_read: canRead, updated_at: new Date().toISOString() },
      { onConflict: "user_id,provider" },
    );
  if (error) throw error;
}

async function saveTokens(userId: string, provider: MeetingProvider, tokens: Tokens) {
  const { error } = await createServiceClient()
    .from("calendar_connections")
    .update({ sealed: seal(JSON.stringify(tokens)), status: "ok", updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("provider", provider);
  if (error) throw error;
}

/** Forget someone's account. Returns its tokens so they can be revoked. */
export async function removeConnection(userId: string, provider: MeetingProvider): Promise<Tokens | null> {
  const { data, error } = await createServiceClient().from("calendar_connections").delete().eq("user_id", userId).eq("provider", provider).select("sealed");
  if (error) throw error;
  return open<Tokens>(data[0]?.sealed);
}

export async function markExpired(userId: string, provider: MeetingProvider) {
  await createServiceClient().from("calendar_connections").update({ status: "expired" }).eq("user_id", userId).eq("provider", provider);
}

/** A working access token for someone's connected account, refreshed when it's about to run out. */
export async function accessToken(userId: string, provider: MeetingProvider): Promise<string> {
  const app = await appCredentials(provider);
  const { data, error } = await createServiceClient()
    .from("calendar_connections")
    .select("sealed")
    .eq("user_id", userId)
    .eq("provider", provider)
    .maybeSingle();
  if (error) throw error;
  const tokens = open<Tokens>(data?.sealed);
  if (!data || !tokens) throw new MeetingError(`Connect your ${COMPANY[provider]} account first.`, true);
  if (tokens.expires_at > Date.now() + 60_000) return tokens.access_token;
  const fresh = await refreshTokens(provider, app, tokens);
  await saveTokens(userId, provider, fresh);
  return fresh.access_token;
}

/** The connected calendar account a Zoom meeting's invitation goes out from, if any. */
export async function invitingCalendar(userId: string): Promise<CalendarProvider | null> {
  const [apps, { data, error }] = await Promise.all([
    loadApps(),
    createServiceClient()
      .from("calendar_connections")
      .select("provider")
      .eq("user_id", userId)
      .eq("status", "ok")
      .in("provider", [...CALENDAR_PROVIDERS]),
  ]);
  if (error) throw error;
  const on = (p: string) => apps.some((a) => a.provider === p && usable(a));
  return (CALENDAR_PROVIDERS.find((p) => data.some((c) => c.provider === p) && on(p)) as CalendarProvider | undefined) ?? null;
}
