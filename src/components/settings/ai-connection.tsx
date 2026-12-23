"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, Check, Copy, KeyRound, Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ButtonSpinner } from "@/components/common/pending-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorText } from "@/lib/client/action-toast";
import { del, get, patch, post, put } from "@/lib/client/api";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { useAdminPeople, useTeams } from "./hooks";
import { Section, SettingsPage } from "./settings-nav";

/* ----------------------------------------------------------------------------
 * Shared bits
 * ------------------------------------------------------------------------- */

type Access = { enabled: boolean; read_only: boolean; allowed: boolean };
type Token = { id: string; name: string; prefix: string; scopes: ("read" | "write" | "delete")[]; created_at: string; last_used_at: string | null; expires_at: string | null; revoked_at: string | null };

const TOKEN_PLACEHOLDER = "YOUR_WORKLOOP_TOKEN";

function serverUrl() {
  return typeof window === "undefined" ? "/api/mcp" : `${window.location.origin}/api/mcp`;
}

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it yourself.");
    }
  };
  return { copied, copy };
}

function CopyField({ value, label, mono = true }: { value: string; label: string; mono?: boolean }) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className={cn("min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs", !mono && "font-sans")}>{value}</code>
      <Button type="button" size="sm" variant="outline" onClick={() => copy("v", value)} aria-label={`Copy ${label}`}>
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

function CodeBlock({ code, label }: { code: string; label: string }) {
  const { copied, copy } = useCopy();
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-lg border bg-muted/40 p-3 pr-20 text-xs leading-relaxed">{code}</pre>
      <Button type="button" size="sm" variant="outline" className="absolute top-2 right-2 h-7" onClick={() => copy("c", code)} aria-label={`Copy ${label}`}>
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/** Step-by-step setup for the common AI apps, with the token filled in when we have it. */
export function SetupGuide({ token }: { token?: string | null }) {
  const url = serverUrl();
  const t = token || TOKEN_PLACEHOLDER;
  const claudeCode = `claude mcp add --transport http workloop ${url} \\\n  --header "Authorization: Bearer ${t}"`;
  const claudeDesktop = JSON.stringify(
    { mcpServers: { workloop: { command: "npx", args: ["-y", "mcp-remote", url, "--header", "Authorization: Bearer ${WORKLOOP_TOKEN}"], env: { WORKLOOP_TOKEN: t } } } },
    null,
    2,
  );
  const cursor = JSON.stringify({ mcpServers: { workloop: { url, headers: { Authorization: `Bearer ${t}` } } } }, null, 2);
  const vscode = JSON.stringify({ servers: { workloop: { type: "http", url, headers: { Authorization: `Bearer ${t}` } } } }, null, 2);
  return (
    <div className="space-y-4 py-4 text-[13px]">
      <ol className="grid gap-2 text-muted-foreground">
        <li><span className="font-medium text-foreground">1.</span> Make an access token in Settings › Profile › AI connection. Copy it right away: Workloop shows it only once.</li>
        <li><span className="font-medium text-foreground">2.</span> Add Workloop to your AI app with the steps for that app. The AI then works as you and sees only what you can see.</li>
        <li><span className="font-medium text-foreground">3.</span> Ask it things like &ldquo;What&apos;s on my plate this week?&rdquo;, &ldquo;Create a bug in WL for the login crash&rdquo; or &ldquo;Add Priya to the Mobile project&rdquo;.</li>
      </ol>
      <p className="text-xs text-muted-foreground">
        The AI can do anything you can do in Workloop, within the token&apos;s permissions (read, write, delete) and the admin&apos;s switches. If it says a tool is missing, reconnect Workloop in your AI app so it loads the latest list.
      </p>
      <div className="space-y-1.5">
        <Label>Server address</Label>
        <CopyField value={url} label="server address" />
      </div>
      {!token ? <p className="text-xs text-muted-foreground">Replace {TOKEN_PLACEHOLDER} with your token in the examples.</p> : null}
      <Tabs defaultValue="claude-code">
        <TabsList className="flex h-auto flex-wrap justify-start">
          <TabsTrigger value="claude-code">Claude Code</TabsTrigger>
          <TabsTrigger value="claude-desktop">Claude Desktop</TabsTrigger>
          <TabsTrigger value="cursor">Cursor</TabsTrigger>
          <TabsTrigger value="vscode">VS Code</TabsTrigger>
          <TabsTrigger value="other">Other apps</TabsTrigger>
        </TabsList>
        <TabsContent value="claude-code" className="space-y-2 pt-2">
          <p className="text-muted-foreground">Run this in a terminal:</p>
          <CodeBlock code={claudeCode} label="Claude Code command" />
        </TabsContent>
        <TabsContent value="claude-desktop" className="space-y-2 pt-2">
          <p className="text-muted-foreground">
            In Claude Desktop open Settings › Developer › Edit Config, add this to <code>claude_desktop_config.json</code> and restart Claude. It needs Node.js on your computer.
          </p>
          <CodeBlock code={claudeDesktop} label="Claude Desktop config" />
        </TabsContent>
        <TabsContent value="cursor" className="space-y-2 pt-2">
          <p className="text-muted-foreground">Add this to <code>~/.cursor/mcp.json</code> (or the project&apos;s <code>.cursor/mcp.json</code>):</p>
          <CodeBlock code={cursor} label="Cursor config" />
        </TabsContent>
        <TabsContent value="vscode" className="space-y-2 pt-2">
          <p className="text-muted-foreground">Add this to <code>.vscode/mcp.json</code> in your project:</p>
          <CodeBlock code={vscode} label="VS Code config" />
        </TabsContent>
        <TabsContent value="other" className="space-y-2 pt-2 text-muted-foreground">
          <p>Any MCP app that supports remote servers over HTTP works: give it the server address and the header <code>Authorization: Bearer &lt;token&gt;</code>.</p>
          <p>Claude on the web and phone, and ChatGPT, only add remote servers that sign in with OAuth, which Workloop doesn&apos;t offer yet. Use one of the apps above for now.</p>
        </TabsContent>
      </Tabs>
    </div>
  );
}

/* ----------------------------------------------------------------------------
 * Profile: my tokens
 * ------------------------------------------------------------------------- */

const tk = ["profile", "tokens"] as const;

export function AiTokensSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: tk, queryFn: ({ signal }) => get<{ tokens: Token[]; access: Access }>("/profile/tokens", signal) });
  const [open, setOpen] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const revoke = useMutation({
    mutationFn: (id: string) => del(`/profile/tokens/${id}`),
    onMutate: (id) => setRevoking(id),
    onSuccess: () => { toast.success("Token revoked. Apps using it stop working now."); void qc.invalidateQueries({ queryKey: tk }); },
    onError: (e) => toast.error(errorText(e, "Couldn't revoke the token")),
    onSettled: () => setRevoking(null),
  });
  const access = q.data?.access;
  const active = (q.data?.tokens ?? []).filter((t) => !t.revoked_at && (!t.expires_at || Date.parse(t.expires_at) > now));

  return (
    <Section
      title="AI connection"
      badge={access ? <Badge variant="outline" className="font-normal">{!access.allowed ? "Off for you" : access.read_only ? "Read-only" : "On"}</Badge> : null}
      description="Let an AI app such as Claude work in Workloop as you, with your access. Tokens are personal: don't share them."
      footer={
        access?.allowed ? (
          <Button size="sm" onClick={() => setOpen(true)}>
            <Plus /> New token
          </Button>
        ) : null
      }
    >
      {q.isPending ? (
        <Skeleton className="my-4 h-20 rounded-lg" />
      ) : !access?.allowed ? (
        <p className="py-4 text-[13px] text-muted-foreground">
          {access?.enabled ? "A workspace admin has turned the AI connection off for you." : "A workspace admin hasn't turned on the AI connection yet. Ask them to switch it on in Settings › AI connection."}
        </p>
      ) : (
        <>
          {secret ? (
            <div className="my-4 space-y-2 rounded-lg border border-foreground/15 bg-muted/40 p-3">
              <p className="text-[13px] font-medium">Copy your new token now. You won&apos;t see it again.</p>
              <CopyField value={secret} label="token" />
            </div>
          ) : null}
          <ul className="divide-y">
            {active.map((t) => (
              <li key={t.id} className={cn("flex items-center gap-3 py-3", revoking === t.id && "opacity-60")}>
                <KeyRound className="size-4 shrink-0 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-[13px] font-medium">
                    {t.name}
                    {(t.scopes ?? ["read"]).map((s) => (
                      <Badge key={s} variant="outline" className="h-4 px-1.5 text-[10px] font-normal capitalize">{s}</Badge>
                    ))}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    <code>{t.prefix}…</code> · made {relativeTime(t.created_at)} · {t.last_used_at ? `used ${relativeTime(t.last_used_at)}` : "never used"}
                    {t.expires_at ? ` · expires ${new Date(t.expires_at).toLocaleDateString()}` : ""}
                  </p>
                </div>
                <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={revoking === t.id} onClick={() => revoke.mutate(t.id)} aria-label={`Revoke ${t.name}`}>
                  {revoking === t.id ? <ButtonSpinner /> : <Trash2 />} Revoke
                </Button>
              </li>
            ))}
            {!active.length ? <li className="py-4 text-[13px] text-muted-foreground">No tokens yet.</li> : null}
          </ul>
          <details className="group border-t" open={!!secret || !active.length}>
            <summary className="cursor-pointer py-3 text-[13px] font-medium select-none">How to connect an AI app</summary>
            <SetupGuide token={secret} />
          </details>
        </>
      )}
      <NewTokenDialog open={open} onOpenChange={setOpen} onMade={(s) => { setSecret(s); void qc.invalidateQueries({ queryKey: tk }); }} />
    </Section>
  );
}

function NewTokenDialog({ open, onOpenChange, onMade }: { open: boolean; onOpenChange: (o: boolean) => void; onMade: (secret: string) => void }) {
  const [name, setName] = useState("Claude");
  const [expiry, setExpiry] = useState("90");
  const [write, setWrite] = useState(true);
  const [remove, setRemove] = useState(false);
  const make = useMutation({
    mutationFn: () =>
      post<{ secret: string }>("/profile/tokens", {
        name,
        expires_in_days: expiry === "never" ? null : Number(expiry),
        scopes: ["read", ...(write ? ["write"] : []), ...(remove ? ["delete"] : [])],
      }),
    onSuccess: (r) => { toast.success("Token made. Copy it now."); onMade(r.secret); onOpenChange(false); },
    onError: (e) => toast.error(errorText(e, "Couldn't make the token")),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New access token</DialogTitle>
          <DialogDescription>Name it after the app that will use it, so you know which one to revoke later.</DialogDescription>
        </DialogHeader>
        <form id="token-form" className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (name.trim()) make.mutate(); }}>
          <div className="space-y-1.5">
            <Label htmlFor="token-name">Name</Label>
            <Input id="token-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Claude Desktop on my laptop" autoFocus />
          </div>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium">What the AI may do</legend>
            <label className="flex items-start gap-2.5 text-[13px]">
              <Checkbox checked disabled className="mt-0.5" aria-label="Read" />
              <span><span className="font-medium">Read</span><span className="block text-xs text-muted-foreground">See projects, tickets, docs and people you can see.</span></span>
            </label>
            <label className="flex items-start gap-2.5 text-[13px]">
              <Checkbox checked={write} onCheckedChange={(v) => { setWrite(v === true); if (v !== true) setRemove(false); }} className="mt-0.5" aria-label="Write" />
              <span><span className="font-medium">Write</span><span className="block text-xs text-muted-foreground">Create and change tickets, docs, sprints, labels, comments and anything else you can change.</span></span>
            </label>
            <label className="flex items-start gap-2.5 text-[13px]">
              <Checkbox checked={remove} disabled={!write} onCheckedChange={(v) => setRemove(v === true)} className="mt-0.5" aria-label="Delete" />
              <span><span className="font-medium">Delete</span><span className="block text-xs text-muted-foreground">Move things to the trash and remove people, labels or fields you are allowed to remove.</span></span>
            </label>
          </fieldset>
          <div className="space-y-1.5">
            <Label htmlFor="token-expiry">Expires</Label>
            <Select value={expiry} onValueChange={setExpiry}>
              <SelectTrigger id="token-expiry"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="30">In 30 days</SelectItem>
                <SelectItem value="90">In 90 days</SelectItem>
                <SelectItem value="365">In a year</SelectItem>
                <SelectItem value="never">Never</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="submit" form="token-form" disabled={!name.trim() || make.isPending}>{make.isPending ? <ButtonSpinner /> : <KeyRound />} Make token</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ----------------------------------------------------------------------------
 * Workspace settings: admin switches
 * ------------------------------------------------------------------------- */

type Rule = {
  id: string;
  allowed: boolean;
  team: { id: string; name: string } | null;
  person: { user_id: string; display_name: string; email: string; avatar_path: string | null } | null;
};
type AdminData = {
  settings: { mcp_enabled: boolean; mcp_read_only: boolean; version: number };
  rules: Rule[];
  tokens: { user_id: string; display_name: string; tokens: number; last_used_at: string | null; can_write?: boolean; can_delete?: boolean }[];
};
const ak = ["admin", "mcp"] as const;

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
    <SettingsPage title="AI connection" description="Let people connect AI apps such as Claude to Workloop through MCP. The AI works as the person who made the token, with their access.">
      {!s ? (
        <Skeleton className="h-48 rounded-xl" />
      ) : (
        <>
          <Section title="Switches" badge={<Badge variant="outline" className="font-normal">{s.mcp_enabled ? (s.mcp_read_only ? "On, read-only" : "On") : "Off"}</Badge>}>
            <div className="divide-y">
              <label className="flex items-start justify-between gap-4 py-4">
                <span>
                  <span className="block text-[13px] font-medium">Allow the AI connection</span>
                  <span className="block text-xs text-muted-foreground">People can make access tokens in their profile. Turning this off stops every token at once.</span>
                </span>
                <span className="flex items-center gap-2">
                  {busy === "mcp_enabled" ? <ButtonSpinner className="size-3.5" /> : null}
                  <Switch checked={s.mcp_enabled} disabled={!!busy} onCheckedChange={(v) => save.mutate({ mcp_enabled: v })} aria-label="Allow the AI connection" />
                </span>
              </label>
              <label className="flex items-start justify-between gap-4 py-4">
                <span>
                  <span className="block text-[13px] font-medium">Read-only</span>
                  <span className="block text-xs text-muted-foreground">AI apps can look things up but can&apos;t create, change or comment.</span>
                </span>
                <span className="flex items-center gap-2">
                  {busy === "mcp_read_only" ? <ButtonSpinner className="size-3.5" /> : null}
                  <Switch checked={s.mcp_read_only} disabled={!!busy || !s.mcp_enabled} onCheckedChange={(v) => save.mutate({ mcp_read_only: v })} aria-label="Read-only" />
                </span>
              </label>
            </div>
          </Section>

          <RulesSection data={q.data!} />

          <Section title="Set up" description="Share these steps with your team. Each person makes their own token in Settings › Profile.">
            <SetupGuide />
          </Section>

          <Section title="People with tokens" description="Who has working tokens. People revoke their own in their profile; turning someone off above stops theirs at once.">
            <ul className="divide-y">
              {q.data!.tokens.map((t) => (
                <li key={t.user_id} className="flex items-center gap-3 py-3 text-[13px]">
                  <UserAvatar user={{ user_id: t.user_id, display_name: t.display_name }} size="sm" />
                  <span className="min-w-0 flex-1 truncate font-medium">{t.display_name}</span>
                  <span className="text-xs text-muted-foreground">
                    {t.tokens} token{t.tokens === 1 ? "" : "s"} · {t.can_delete ? "read, write, delete" : t.can_write ? "read, write" : "read only"} · {t.last_used_at ? `used ${relativeTime(t.last_used_at)}` : "never used"}
                  </span>
                </li>
              ))}
              {!q.data!.tokens.length ? <li className="py-4 text-[13px] text-muted-foreground">Nobody has a token yet.</li> : null}
            </ul>
          </Section>
        </>
      )}
    </SettingsPage>
  );
}

function RulesSection({ data }: { data: AdminData }) {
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
    <Section title="Teams and people" description="Turn the connection off for a team, or on or off for one person. A person's own setting wins over their team's.">
      <div className="flex flex-col gap-2 py-4 sm:flex-row">
        <Select value={kind} onValueChange={(v) => { setKind(v as "person" | "team"); setTarget(""); }}>
          <SelectTrigger className="sm:w-28" aria-label="Team or person"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="person">Person</SelectItem>
            <SelectItem value="team">Team</SelectItem>
          </SelectContent>
        </Select>
        <Select value={target} onValueChange={setTarget}>
          <SelectTrigger className="min-w-0 flex-1" aria-label={kind === "team" ? "Team" : "Person"}><SelectValue placeholder={kind === "team" ? "Pick a team" : "Pick a person"} /></SelectTrigger>
          <SelectContent>
            {options.map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={allowed} onValueChange={setAllowed}>
          <SelectTrigger className="sm:w-28" aria-label="On or off"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="false">Off</SelectItem>
            {kind === "person" ? <SelectItem value="true">On</SelectItem> : null}
          </SelectContent>
        </Select>
        <Button variant="outline" disabled={!target || add.isPending} onClick={() => add.mutate()}>{add.isPending ? <ButtonSpinner /> : <Plus />} Add</Button>
      </div>
      <ul className="divide-y border-t">
        {data.rules.map((r) => (
          <li key={r.id} className={cn("flex items-center gap-3 py-3 text-[13px]", removing === r.id && "opacity-60")}>
            {r.person ? <UserAvatar user={r.person} size="sm" /> : <Bot className="size-4 text-muted-foreground" />}
            <span className="min-w-0 flex-1 truncate">
              <span className="font-medium">{r.person?.display_name ?? r.team?.name}</span>
              <span className="text-muted-foreground"> · {r.team ? "team" : "person"}</span>
            </span>
            <Badge variant="outline" className="font-normal">{r.allowed ? "On" : "Off"}</Badge>
            <Button size="icon" variant="ghost" className="size-7" disabled={removing === r.id} onClick={() => remove.mutate(r.id)} aria-label="Remove exception">
              {removing === r.id ? <ButtonSpinner /> : <X />}
            </Button>
          </li>
        ))}
        {!data.rules.length ? <li className="py-4 text-[13px] text-muted-foreground">No exceptions: everyone can connect while the switch is on.</li> : null}
      </ul>
    </Section>
  );
}

