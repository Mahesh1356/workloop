import "server-only";
import { createServiceClient } from "@/lib/server/supabase";
import { seal, unseal } from "@/lib/server/seal";

export type Provider = "slack" | "teams" | "intercom";

export type SlackConfig = { default_project?: string | null; team_id?: string | null; team_name?: string | null };
export type SlackSecrets = { signing_secret?: string; bot_token?: string };
export type TeamsConfig = { default_project?: string | null; app_id?: string | null; tenant_id?: string | null };
export type TeamsSecrets = { app_password?: string };
export type IntercomConfig = { default_project?: string | null; admin_id?: string | null; region?: "us" | "eu" | "au"; app_id?: string | null; app_name?: string | null };
export type IntercomSecrets = { access_token?: string; client_secret?: string };

type ConfigOf = { slack: SlackConfig; teams: TeamsConfig; intercom: IntercomConfig };
type SecretsOf = { slack: SlackSecrets; teams: TeamsSecrets; intercom: IntercomSecrets };

export type ChatApp<P extends Provider> = {
  provider: P;
  enabled: boolean;
  config: ConfigOf[P];
  secrets: SecretsOf[P];
  version: number;
  last_event_at: string | null;
  updated_at: string | null;
};

/** Loads one app with its secrets decrypted (server only). Missing rows read as "not set up". */
export async function loadApp<P extends Provider>(provider: P): Promise<ChatApp<P>> {
  const svc = createServiceClient();
  const [{ data: row, error }, { data: sec, error: e2 }] = await Promise.all([
    svc.from("chat_apps").select("*").eq("provider", provider).maybeSingle(),
    svc.from("chat_app_secrets").select("sealed").eq("provider", provider).maybeSingle(),
  ]);
  if (error) throw error;
  if (e2) throw e2;
  let secrets = {} as SecretsOf[P];
  if (sec?.sealed) {
    try {
      secrets = JSON.parse(unseal(sec.sealed));
    } catch {
      secrets = {} as SecretsOf[P]; // WORKLOOP_SECRET changed: the admin pastes them again
    }
  }
  return {
    provider,
    enabled: row?.enabled ?? false,
    config: (row?.config ?? {}) as ConfigOf[P],
    secrets,
    version: row?.version ?? 0,
    last_event_at: row?.last_event_at ?? null,
    updated_at: row?.updated_at ?? null,
  };
}

/** Saves settings. Secrets given as undefined keep their saved value; empty strings clear them. */
export async function saveApp<P extends Provider>(
  provider: P,
  patch: { enabled?: boolean; config?: Partial<ConfigOf[P]>; secrets?: Partial<SecretsOf[P]> },
  userId: string,
  version: number,
): Promise<"ok" | "conflict"> {
  const svc = createServiceClient();
  const current = await loadApp(provider);
  if (current.version !== version) return "conflict";
  const config = { ...current.config, ...(patch.config ?? {}) };
  const enabled = patch.enabled ?? current.enabled;
  if (current.version === 0) {
    const { error } = await svc.from("chat_apps").insert({ provider, enabled, config: config as never, updated_by: userId });
    if (error) {
      if (error.code === "23505") return "conflict";
      throw error;
    }
  } else {
    const { data, error } = await svc
      .from("chat_apps")
      .update({ enabled, config: config as never, updated_by: userId })
      .eq("provider", provider)
      .eq("version", version)
      .select("provider");
    if (error) throw error;
    if (!data?.length) return "conflict";
  }
  if (patch.secrets) {
    const merged: Record<string, string> = { ...(current.secrets as Record<string, string>) };
    for (const [k, v] of Object.entries(patch.secrets)) {
      if (v === undefined) continue;
      if (v === "") delete merged[k];
      else merged[k] = v as string;
    }
    const { error } = await svc.from("chat_app_secrets").upsert({ provider, sealed: seal(JSON.stringify(merged)) }, { onConflict: "provider" });
    if (error) throw error;
  }
  return "ok";
}

export async function touchApp(provider: Provider) {
  await createServiceClient().from("chat_apps").update({ last_event_at: new Date().toISOString() }).eq("provider", provider);
}
