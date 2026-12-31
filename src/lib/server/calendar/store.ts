import "server-only";
import { createServiceClient } from "@/lib/server/supabase";
import { seal, unseal } from "@/lib/server/seal";
import { MEETING_PROVIDERS, PROVIDER_NAME, type MeetingProvider } from "@/lib/shared/meetings";
import { MeetingError, refreshTokens, type AppCredentials, type Tokens } from "./providers";

/** Server only: nothing here may be sent to the browser as it is (secrets and tokens). */
function open<T>(sealed: string | null | undefined): T | null {
  if (!sealed) return null;
  try {
    return JSON.parse(unseal(sealed)) as T;
  } catch {
    return null; // WORKLOOP_SECRET changed: it has to be entered or connected again
  }
}

export type CalendarApp = { provider: MeetingProvider; enabled: boolean; client_id: string | null; tenant_id: string | null; secret: string | null; version: number };

export async function loadApps(): Promise<CalendarApp[]> {
  const { data, error } = await createServiceClient().from("calendar_apps").select("*");
  if (error) throw error;
  return MEETING_PROVIDERS.map((provider) => {
    const r = data.find((x) => x.provider === provider);
    return { provider, enabled: r?.enabled ?? false, client_id: r?.client_id ?? null, tenant_id: r?.tenant_id ?? null, secret: open<string>(r?.sealed_secret), version: r?.version ?? 0 };
  });
}

/** Save an app's settings. False when someone else saved first. */
export async function saveApp(app: CalendarApp, secret: string | undefined, userId: string): Promise<boolean> {
  const svc = createServiceClient();
  const row = {
    enabled: app.enabled,
    client_id: app.client_id,
    tenant_id: app.tenant_id,
    ...(secret ? { sealed_secret: seal(JSON.stringify(secret)) } : {}),
    updated_by: userId,
    updated_at: new Date().toISOString(),
  };
  if (app.version === 0) {
    const { error } = await svc.from("calendar_apps").insert({ provider: app.provider, ...row });
    if (error?.code === "23505") return false;
    if (error) throw error;
    return true;
  }
  const { data, error } = await svc.from("calendar_apps").update({ ...row, version: app.version + 1 }).eq("provider", app.provider).eq("version", app.version).select("provider");
  if (error) throw error;
  return data.length > 0;
}

const usable = (a: CalendarApp) => a.enabled && !!a.client_id && !!a.secret;

/** Which providers people can use, and which they connected. */
export async function calendarState(userId: string) {
  const [apps, mine] = await Promise.all([loadApps(), createServiceClient().from("calendar_connections").select("provider,email,status").eq("user_id", userId)]);
  if (mine.error) throw mine.error;
  return {
    providers: apps.map((a) => {
      const c = mine.data.find((x) => x.provider === a.provider);
      return { provider: a.provider, available: usable(a), connected: c ? { email: c.email, expired: c.status !== "ok" } : null };
    }),
  };
}

export async function appCredentials(provider: MeetingProvider): Promise<AppCredentials> {
  const a = (await loadApps()).find((x) => x.provider === provider)!;
  if (!usable(a)) throw new MeetingError(`${PROVIDER_NAME[provider]} isn't turned on in Workloop. An admin can do that in Settings › Meetings.`);
  return { clientId: a.client_id!, clientSecret: a.secret!, tenantId: a.tenant_id };
}

export async function saveConnection(userId: string, provider: MeetingProvider, email: string, tokens: Tokens) {
  const { error } = await createServiceClient()
    .from("calendar_connections")
    .upsert({ user_id: userId, provider, email, sealed: seal(JSON.stringify(tokens)), status: "ok", updated_at: new Date().toISOString() }, { onConflict: "user_id,provider" });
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
  const { data, error } = await createServiceClient().from("calendar_connections").select("email,sealed").eq("user_id", userId).eq("provider", provider).maybeSingle();
  if (error) throw error;
  const tokens = open<Tokens>(data?.sealed);
  if (!data || !tokens) throw new MeetingError(`Connect your ${provider === "google" ? "Google" : "Microsoft"} account first.`, true);
  if (tokens.expires_at > Date.now() + 60_000) return tokens.access_token;
  const fresh = await refreshTokens(provider, app, tokens);
  await saveConnection(userId, provider, data.email, fresh);
  return fresh.access_token;
}
