"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, LayoutGrid, Plug, Plus, Users, UsersRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { AppCardGridSkeleton, SectionCardSkeleton } from "@/components/app/skeletons";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ButtonSpinner } from "@/components/common/pending-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorText } from "@/lib/client/action-toast";
import { del, get, patch, put } from "@/lib/client/api";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { useAdminPeople, useTeams } from "../hooks";
import { Section, SettingRow, SettingsPage, StatusPill } from "../settings-nav";
import { AiAppCards } from "./provider-cards";

export type Rule = {
  id: string;
  allowed: boolean;
  team: { id: string; name: string } | null;
  person: { user_id: string; display_name: string; email: string; avatar_path: string | null } | null;
};
export type AdminData = {
  settings: { mcp_enabled: boolean; mcp_read_only: boolean; version: number };
  rules: Rule[];
  tokens: { user_id: string; display_name: string; tokens: number; apps?: number; last_used_at: string | null; can_write?: boolean; can_delete?: boolean }[];
};
export const ak = ["admin", "mcp"] as const;

export function AiConnectionAdmin() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ak, queryFn: ({ signal }) => get<AdminData>("/admin/mcp", signal) });
  const s = q.data?.settings;
  const [busy, setBusy] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (p: Partial<AdminData["settings"]>) => patch<{ settings: AdminData["settings"] }>("/admin/mcp", { version: s!.version, ...p }),
    onMutate: (p) => setBusy(Object.keys(p)[0] ?? null),
    onSuccess: (r, p) => {
      qc.setQueryData<AdminData>(ak, (old) => (old ? { ...old, settings: r.settings } : old));
      toast.success(p.mcp_enabled !== undefined ? (p.mcp_enabled ? "AI connection turned on" : "AI connection turned off") : p.mcp_read_only ? "AI connection is read-only now" : "AI connection can make changes now");
    },
    onError: (e) => { toast.error(errorText(e, "Couldn't save")); void qc.invalidateQueries({ queryKey: ak }); },
    onSettled: () => setBusy(null),
  });

  return (
    <SettingsPage title="AI connection" description="Let people connect AI apps such as Claude, ChatGPT, Cursor and Antigravity to Workloop through MCP. The AI works as the person who connected it, with their access.">
      {!s ? (
        <>
          <SectionCardSkeleton rows={2} />
          <AppCardGridSkeleton count={3} />
        </>
      ) : (
        <>
          <Section
            icon={<Plug />}
            tone="violet"
            title="Access"
            description="Whether AI apps can reach this workspace at all, and what they may do."
            badge={<StatusPill tone={s.mcp_enabled ? (s.mcp_read_only ? "blue" : "green") : undefined}>{s.mcp_enabled ? (s.mcp_read_only ? "On, read-only" : "On") : "Off"}</StatusPill>}
          >
            <div className="divide-y">
              <SettingRow
                icon={<Plug />}
                tone={s.mcp_enabled ? "green" : undefined}
                htmlFor="ai-allow"
                title="Allow the AI connection"
                description={<>People can connect AI apps: Claude and ChatGPT sign in with Workloop, editors use a token from the person&apos;s profile. Turning this off stops every app and token at once.</>}
                control={<>
                  {busy === "mcp_enabled" ? <ButtonSpinner className="size-3.5" /> : null}
                  <Switch id="ai-allow" checked={s.mcp_enabled} disabled={!!busy} onCheckedChange={(v) => save.mutate({ mcp_enabled: v })} aria-label="Allow the AI connection" />
                </>}
              />
              <SettingRow
                icon={<Eye />}
                tone={s.mcp_enabled && s.mcp_read_only ? "blue" : undefined}
                htmlFor="ai-readonly"
                title="Read-only"
                description="AI apps can look things up but can't create, change or comment."
                control={<>
                  {busy === "mcp_read_only" ? <ButtonSpinner className="size-3.5" /> : null}
                  <Switch id="ai-readonly" checked={s.mcp_read_only} disabled={!!busy || !s.mcp_enabled} onCheckedChange={(v) => save.mutate({ mcp_read_only: v })} aria-label="Read-only" />
                </>}
              />
            </div>
          </Section>

          <RulesSection data={q.data!} />

          <Section icon={<LayoutGrid />} tone="blue" title="Apps" description="Each person connects their own app and signs in with Workloop. Open an app for its steps to share with your team.">
            <AiAppCards off={!s.mcp_enabled} />
          </Section>

          <Section icon={<Users />} tone="cyan" title="People with AI apps" description="Who has working tokens or connected apps. People remove their own in their profile; turning someone off above stops theirs at once.">
            <ul className="divide-y">
              {q.data!.tokens.map((t) => (
                <li key={t.user_id} className="flex items-center gap-3 py-3 text-ui">
                  <UserAvatar user={{ user_id: t.user_id, display_name: t.display_name }} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.display_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {[t.tokens ? `${t.tokens} token${t.tokens === 1 ? "" : "s"}` : null, t.apps ? `${t.apps} app${t.apps === 1 ? "" : "s"}` : null].filter(Boolean).join(", ")} · {t.can_delete ? "read, write, delete" : t.can_write ? "read, write" : "read only"} · {t.last_used_at ? `used ${relativeTime(t.last_used_at)}` : "never used"}
                  </span>
                </li>
              ))}
              {!q.data!.tokens.length ? <li className="py-4 text-ui text-muted-foreground">Nobody has connected an AI app yet.</li> : null}
            </ul>
          </Section>
        </>
      )}
    </SettingsPage>
  );
}

export function RulesSection({ data }: { data: AdminData }) {
  const qc = useQueryClient();
  const teams = useTeams();
  const people = useAdminPeople();
  const [kind, setKind] = useState<"person" | "team">("person");
  const [target, setTarget] = useState("");
  const [allowed, setAllowed] = useState("false");
  const [removing, setRemoving] = useState<string | null>(null);
  const add = useMutation({
    mutationFn: () => put("/admin/mcp", { [kind === "team" ? "team_id" : "user_id"]: target, allowed: allowed === "true" }),
    onSuccess: () => { toast.success("Exception saved"); setTarget(""); void qc.invalidateQueries({ queryKey: ak }); },
    onError: (e) => toast.error(errorText(e, "Couldn't save the exception")),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/admin/mcp?id=${id}`),
    onMutate: (id) => setRemoving(id),
    onSuccess: () => { toast.success("Exception removed"); void qc.invalidateQueries({ queryKey: ak }); },
    onError: (e) => toast.error(errorText(e, "Couldn't remove it")),
    onSettled: () => setRemoving(null),
  });
  const options = kind === "team" ? (teams.data ?? []).map((t) => ({ id: t.id, name: t.name })) : (people.data ?? []).filter((p) => !p.deactivated_at).map((p) => ({ id: p.user_id, name: p.display_name }));

  return (
    <Section icon={<UsersRound />} tone="orange" title="Teams and people" description="Turn the connection off for a team, or on or off for one person. A person's own setting wins over their team's.">
      <div className="my-4 rounded-xl border bg-muted/30 p-3">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Add an exception</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={kind} onValueChange={(v) => { setKind(v as "person" | "team"); setTarget(""); }}>
            <SelectTrigger className="bg-background sm:w-28" aria-label="Team or person"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="person">Person</SelectItem>
              <SelectItem value="team">Team</SelectItem>
            </SelectContent>
          </Select>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="min-w-0 flex-1 bg-background" aria-label={kind === "team" ? "Team" : "Person"}><SelectValue placeholder={kind === "team" ? "Pick a team" : "Pick a person"} /></SelectTrigger>
            <SelectContent>
              {options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={allowed} onValueChange={setAllowed}>
            <SelectTrigger className="bg-background sm:w-28" aria-label="On or off"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="false">Off</SelectItem>
              {kind === "person" ? <SelectItem value="true">On</SelectItem> : null}
            </SelectContent>
          </Select>
          <Button disabled={!target || add.isPending} onClick={() => add.mutate()}>{add.isPending ? <ButtonSpinner /> : <Plus />} Add</Button>
        </div>
      </div>
      {data.rules.length ? (
        <ul className="divide-y border-t">
          {data.rules.map((r) => (
            <li key={r.id} className={cn("flex items-center gap-3 py-3 text-ui", removing === r.id && "opacity-60")}>
              {r.person ? (
                <UserAvatar user={r.person} size="md" />
              ) : (
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><UsersRound className="size-4" /></span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.person?.display_name ?? r.team?.name}</span>
                <span className="block text-xs text-muted-foreground">{r.team ? "Team" : "Person"}</span>
              </span>
              <StatusPill tone={r.allowed ? "green" : "red"}>{r.allowed ? "On" : "Off"}</StatusPill>
              <Button size="icon-xs" variant="ghost" className="text-muted-foreground" disabled={removing === r.id} onClick={() => remove.mutate(r.id)} aria-label="Remove exception">
                {removing === r.id ? <ButtonSpinner /> : <X />}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex items-center gap-3 border-t py-4 text-ui text-muted-foreground">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted"><UsersRound className="size-4" /></span>
          No exceptions: everyone can connect while the switch is on.
        </div>
      )}
    </Section>
  );
}

