"use client";

import { useState } from "react";
import { Bell, CheckCircle2, KeyRound, MoreHorizontal, Pencil, Plus, RotateCw, Send, Trash2, XCircle, History, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { CopyField } from "./copy-field";
import { BrandIcon } from "./brand-icons";
import {
  KIND_NAME, useChannels, useCreateChannel, useDeleteChannel, useDeliveries, useRetryDelivery, useRotateChannelSecret, useTestChannel, useUpdateChannel,
  type Channel, type ChannelKind, type EventDef, type Scope,
} from "./channel-hooks";

const KINDS: ChannelKind[] = ["slack", "teams", "discord", "google_chat", "webhook"];
const KIND_HINT: Record<ChannelKind, string> = {
  slack: "Incoming webhook",
  teams: "Workflows webhook",
  discord: "Channel webhook",
  google_chat: "Space webhook",
  webhook: "Your own server",
};
const PLACEHOLDER: Record<ChannelKind, string> = {
  slack: "https://hooks.slack.com/services/…",
  teams: "https://…logic.azure.com/workflows/…",
  discord: "https://discord.com/api/webhooks/…",
  google_chat: "https://chat.googleapis.com/v1/spaces/…/messages?key=…&token=…",
  webhook: "https://example.com/workloop-events",
};
const DEFAULT_PROJECT_EVENTS = ["ticket.created", "ticket.status_changed", "sprint.started", "sprint.completed"];

/**
 * Chat and webhook notifications for a project or a docs space. With `kind`, it lists only
 * that app's channels, as in the Integrations side panel, without its own header.
 */
export function NotificationChannels({ scope, embedded = false, kind, addKind = null, onAddClosed }: {
  scope: Scope;
  embedded?: boolean;
  /** Only this app's channels (the Integrations side panel). */
  kind?: ChannelKind;
  /** Opens "Add a notification channel" with this app picked (a card's Add channel button). */
  addKind?: ChannelKind | null;
  onAddClosed?: () => void;
}) {
  const q = useChannels(scope);
  const [addingHere, setAddingHere] = useState(false);
  const adding = addingHere || addKind != null;
  const setAdding = (o: boolean) => {
    setAddingHere(o);
    if (!o) onAddClosed?.();
  };
  const [secret, setSecret] = useState<string | null>(null);
  const [editing, setEditing] = useState<Channel | null>(null);
  const [log, setLog] = useState<Channel | null>(null);
  const canManage = q.data?.can_manage ?? false;
  const events = q.data?.events ?? [];
  const where = scope.project ? "project" : "space";
  const list = (q.data?.channels ?? []).filter((c) => !kind || c.kind === kind);
  const what = kind ? (kind === "webhook" ? "webhooks" : `${KIND_NAME[kind]} channels`) : "channels";
  const panel = !!kind;

  return (
    <section className={cn(!embedded && "rounded-xl border bg-card", panel && "space-y-3")}>
      {panel ? (
        canManage && list.length > 0 ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-medium">{list.length} {list.length === 1 ? what.replace(/s$/, "") : what}</p>
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus /> Add another</Button>
          </div>
        ) : null
      ) : (
        <header className={cn("flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between", embedded ? "pb-3" : "border-b p-4 md:p-5")}>
          <div className="flex min-w-0 gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-foreground text-background">
              <Bell className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold">Chat and webhook notifications</h2>
              <p className="text-sm text-muted-foreground">
                Post {where === "project" ? "ticket and sprint" : "new doc"} updates to Slack, Microsoft Teams, Discord or Google Chat, or send them to your own webhook. No app to install.
              </p>
            </div>
          </div>
          {canManage && list.length > 0 ? (
            <Button size="sm" onClick={() => setAdding(true)} className="shrink-0">
              <Plus /> Add channel
            </Button>
          ) : null}
        </header>
      )}

      {q.isPending ? (
        <div className={cn("space-y-3", !embedded && "p-5")}><Skeleton className="h-5 w-56" /><Skeleton className="h-16 w-full" /></div>
      ) : q.error ? (
        <p className={cn("text-sm text-destructive", !embedded && "p-5")}>{q.error.message}</p>
      ) : !canManage ? (
        <p className={cn("text-sm text-muted-foreground", !embedded && "p-5")}>
          Only {where === "project" ? "people whose role can manage this project's integrations" : "admins of this space"} can set up notifications.
        </p>
      ) : list.length === 0 ? (
        <Empty className={cn("py-10", panel ? "rounded-lg border" : "border-0")}>
          <EmptyHeader>
            <EmptyMedia variant="icon"><Bell /></EmptyMedia>
            <EmptyTitle>No {what} yet</EmptyTitle>
            <EmptyDescription>{kind === "webhook" ? "Add your server's address and pick which updates it gets." : "Paste a webhook address from your chat app and pick which updates it gets."}</EmptyDescription>
          </EmptyHeader>
          <EmptyContent><Button size="sm" onClick={() => setAdding(true)}><Plus /> {kind === "webhook" ? "Add a webhook" : "Add a channel"}</Button></EmptyContent>
        </Empty>
      ) : (
        <ul className={cn("divide-y", (embedded || panel) && "rounded-lg border")}>
          {list.map((c) => (
            <ChannelRow key={c.id} c={c} scope={scope} events={events} onEdit={setEditing} onLog={setLog} onSecret={setSecret} />
          ))}
        </ul>
      )}

      <AddDialog key={addKind ?? kind ?? "slack"} initialKind={addKind ?? kind ?? "slack"} open={adding} onOpenChange={setAdding} scope={scope} events={events} onSecret={setSecret} />
      <EditDialog channel={editing} onClose={() => setEditing(null)} scope={scope} events={events} />
      <LogDialog channel={log} onClose={() => setLog(null)} events={events} />
      <SecretDialog secret={secret} onClose={() => setSecret(null)} />
    </section>
  );
}

function eventsLabel(keys: string[], defs: EventDef[]) {
  if (!keys.length) return "No events picked";
  if (keys.length === defs.length) return "All updates";
  return defs.filter((d) => keys.includes(d.key)).map((d) => d.label).join(", ");
}

function ChannelRow({ c, scope, events, onEdit, onLog, onSecret }: {
  c: Channel; scope: Scope; events: EventDef[]; onEdit: (c: Channel) => void; onLog: (c: Channel) => void; onSecret: (s: string) => void;
}) {
  const update = useUpdateChannel(scope);
  const test = useTestChannel(scope);
  const remove = useDeleteChannel(scope);
  const rotate = useRotateChannelSecret();
  const [confirm, setConfirm] = useState(false);
  const busy = update.isPending || test.isPending || remove.isPending || rotate.isPending;
  return (
    <li className={cn("flex flex-col gap-3 p-4 sm:flex-row sm:items-center md:px-5", pendingClass(busy))} {...pendingProps(busy)}>
      <span className="flex size-8 shrink-0 items-center justify-center self-start rounded-md border bg-background sm:self-center">
        <BrandIcon brand={c.kind} className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-medium">{c.name}</span>
          <Badge variant="outline" className="font-normal">{KIND_NAME[c.kind]}</Badge>
          {!c.enabled ? (
            <Badge variant="secondary" className="font-normal">Paused</Badge>
          ) : c.last_status === "failing" ? (
            <span className="inline-flex items-center gap-1 text-xs text-destructive"><XCircle className="size-3.5" /> Failing</span>
          ) : c.last_status === "ok" ? (
            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><CheckCircle2 className="size-3.5" /> Working</span>
          ) : null}
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">
          <span className="font-mono">{c.url_hint}</span> · {eventsLabel(c.events, events)}
          {c.last_delivery_at ? ` · last sent ${relativeTime(c.last_delivery_at)}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <PendingButton size="sm" variant="outline" pending={test.isPending} onClick={() => test.mutate(c.id)}>
          <Send /> Send test
        </PendingButton>
        <Switch
          aria-label={c.enabled ? "Pause notifications" : "Turn notifications on"}
          checked={c.enabled}
          disabled={update.isPending}
          onCheckedChange={(v) => update.mutate({ c, patch: { enabled: v } })}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="size-8" aria-label={`More for ${c.name}`}><MoreHorizontal /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onEdit(c)}><Pencil /> Edit</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onLog(c)}><History /> Delivery log</DropdownMenuItem>
            {c.kind === "webhook" ? (
              <DropdownMenuItem onSelect={() => rotate.mutate(c.id, { onSuccess: (r) => onSecret(r.signing_secret) })}><KeyRound /> New signing secret</DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(true)}><Trash2 /> Remove</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {c.name}?</AlertDialogTitle>
            <AlertDialogDescription>Workloop stops posting there and deletes the saved address and delivery log. The webhook itself stays in {KIND_NAME[c.kind]} until you delete it there.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => remove.mutate(c.id)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}

function SetupSteps({ kind }: { kind: ChannelKind }) {
  const steps: Record<ChannelKind, React.ReactNode[]> = {
    slack: [
      <>Go to <b>api.slack.com/apps</b>, choose <b>Create New App → From scratch</b>, name it Workloop and pick your workspace.</>,
      <>Open <b>Incoming Webhooks</b>, turn on <b>Activate Incoming Webhooks</b>, then <b>Add New Webhook to Workspace</b>.</>,
      <>Pick the channel, choose <b>Allow</b>, and copy the webhook URL. For a private channel, join it first.</>,
    ],
    teams: [
      <>In Teams, go to the channel, choose <b>More options (…)</b> next to it, then <b>Workflows</b>.</>,
      <>Pick the template <b>Send webhook alerts to a channel</b>, check the team and channel, then <b>Save</b>.</>,
      <>Copy the webhook link it shows. (The old Office 365 &quot;Incoming Webhook&quot; connector was retired in 2026, so use Workflows.)</>,
    ],
    discord: [
      <>In Discord, open the channel&apos;s settings (<b>Edit Channel</b>), then <b>Integrations → Webhooks</b>. You need the Manage Webhooks permission.</>,
      <>Choose <b>New Webhook</b>, name it Workloop, then <b>Copy Webhook URL</b>.</>,
    ],
    google_chat: [
      <>Open the space in Google Chat <b>in a browser</b> (not the phone app).</>,
      <>Click the space name, choose <b>Apps &amp; integrations → Add webhooks</b>, name it Workloop and save.</>,
      <>Open the webhook&apos;s menu and copy the link. Needs a Google Workspace Business or Enterprise account where webhooks are allowed.</>,
    ],
    webhook: [
      <>Workloop sends a JSON <b>POST</b> to your https address for each event you pick.</>,
      <>Each request is signed. After you save, you get a signing secret to check the <code className="rounded bg-muted px-1 font-mono text-[11px]">X-Workloop-Signature</code> header.</>,
    ],
  };
  return (
    <ol className="space-y-1.5 rounded-lg bg-muted/50 p-3 text-[13px]">
      {steps[kind].map((s, i) => (
        <li key={i} className="flex gap-2">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-[11px] font-medium ring-1 ring-border">{i + 1}</span>
          <span className="min-w-0">{s}</span>
        </li>
      ))}
    </ol>
  );
}

function EventPicker({ events, value, onChange }: { events: EventDef[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1.5 text-sm font-medium">Which updates?</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {events.map((e) => {
          const id = `ev-${e.key}`;
          return (
            <label key={e.key} htmlFor={id} className="flex items-center gap-2 text-[13px]">
              <Checkbox
                id={id}
                checked={value.includes(e.key)}
                onCheckedChange={(v) => onChange(v ? [...value, e.key] : value.filter((k) => k !== e.key))}
              />
              {e.label}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function AddDialog({ open, onOpenChange, scope, events, onSecret, initialKind }: {
  open: boolean; onOpenChange: (o: boolean) => void; scope: Scope; events: EventDef[]; onSecret: (s: string) => void; initialKind: ChannelKind;
}) {
  const create = useCreateChannel(scope);
  const [kind, setKind] = useState<ChannelKind>(initialKind);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<string[] | null>(null);
  const defaults = scope.project ? DEFAULT_PROJECT_EVENTS : events.map((e) => e.key);
  const value = picked ?? defaults;
  const reset = () => { setName(""); setUrl(""); setPicked(null); setKind(initialKind); };
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add a notification channel</DialogTitle>
          <DialogDescription>Workloop keeps the address encrypted and never shows it again.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            create.mutate(
              { kind, name: name.trim() || KIND_NAME[kind], url: url.trim(), events: value },
              {
                onSuccess: (r) => {
                  onOpenChange(false);
                  reset();
                  if (r.signing_secret) onSecret(r.signing_secret);
                },
              },
            );
          }}
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="App">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={cn(
                  "flex items-start gap-2.5 rounded-lg border px-3 py-2 text-left text-[13px] transition-colors hover:bg-accent/50",
                  kind === k && "border-foreground bg-accent/40 font-medium",
                )}
              >
                <BrandIcon brand={k} className="mt-0.5 size-[18px]" />
                <span className="min-w-0">
                  {KIND_NAME[k]}
                  <span className="block text-xs font-normal text-muted-foreground">{KIND_HINT[k]}</span>
                </span>
              </button>
            ))}
          </div>
          <SetupSteps kind={kind} />
          <div className="space-y-1.5">
            <Label htmlFor="ch-url">Webhook address</Label>
            <Input id="ch-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={PLACEHOLDER[kind]} autoComplete="off" spellCheck={false} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ch-name">Name</Label>
            <Input id="ch-name" value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === "webhook" ? "My service" : "#engineering"} maxLength={80} />
          </div>
          {events.length > 1 ? <EventPicker events={events} value={value} onChange={setPicked} /> : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <PendingButton type="submit" pending={create.isPending} disabled={!url.trim() || value.length === 0}>Add channel</PendingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({ channel, onClose, scope, events }: { channel: Channel | null; onClose: () => void; scope: Scope; events: EventDef[] }) {
  const update = useUpdateChannel(scope);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [seen, setSeen] = useState<string | null>(null);
  if (channel && seen !== channel.id) {
    setSeen(channel.id);
    setName(channel.name);
    setUrl("");
    setPicked(channel.events);
  }
  return (
    <Dialog open={!!channel} onOpenChange={(o) => { if (!o) { onClose(); setSeen(null); } }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit {channel?.name}</DialogTitle>
          <DialogDescription>{channel ? `${KIND_NAME[channel.kind]} · ${channel.url_hint}` : ""}</DialogDescription>
        </DialogHeader>
        {channel ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              update.mutate(
                { c: channel, patch: { name: name.trim(), events: picked, ...(url.trim() ? { url: url.trim() } : {}) } },
                { onSuccess: () => { onClose(); setSeen(null); } },
              );
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="che-name">Name</Label>
              <Input id="che-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="che-url">New webhook address <span className="font-normal text-muted-foreground">(only to replace it)</span></Label>
              <Input id="che-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={PLACEHOLDER[channel.kind]} autoComplete="off" spellCheck={false} />
            </div>
            {events.length > 1 ? <EventPicker events={events} value={picked} onChange={setPicked} /> : null}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
              <PendingButton type="submit" pending={update.isPending} disabled={picked.length === 0}>Save</PendingButton>
            </DialogFooter>
          </form>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

const STATUS: Record<string, { label: string; className: string }> = {
  sent: { label: "Sent", className: "text-muted-foreground" },
  pending: { label: "Waiting", className: "text-muted-foreground" },
  sending: { label: "Sending", className: "text-muted-foreground" },
  failed: { label: "Will retry", className: "text-amber-700 dark:text-amber-400" },
  dead: { label: "Stopped", className: "text-destructive" },
};

function LogDialog({ channel, onClose, events }: { channel: Channel | null; onClose: () => void; events: EventDef[] }) {
  const q = useDeliveries(channel?.id ?? null);
  const retry = useRetryDelivery(channel?.id ?? "");
  const label = (k: string) => events.find((e) => e.key === k)?.label ?? k;
  return (
    <Dialog open={!!channel} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Delivery log: {channel?.name}</DialogTitle>
          <DialogDescription>The last 50 deliveries. Failed ones retry after 1, 5 and 30 minutes, then 2 and 12 hours.</DialogDescription>
        </DialogHeader>
        {q.isPending ? (
          <Skeleton className="h-24 w-full" />
        ) : !q.data?.deliveries.length ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Nothing sent yet. Use Send test, or make a change that matches the picked updates.</p>
        ) : (
          <ul className="divide-y rounded-lg border">
            {q.data.deliveries.map((d) => (
              <li key={d.id} className="flex items-start gap-3 px-3 py-2.5 text-[13px]">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2">
                    <span className="font-medium">{label(d.event)}</span>
                    <span className={cn("text-xs", STATUS[d.status]?.className)}>{STATUS[d.status]?.label ?? d.status}</span>
                    {d.response_status ? <span className="font-mono text-xs text-muted-foreground">{d.response_status}</span> : null}
                  </div>
                  {d.last_error ? <p className="mt-0.5 text-xs break-words text-muted-foreground">{d.last_error}</p> : null}
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <Clock className="size-3" /> {relativeTime(d.created_at)}
                    {d.attempts > 1 ? ` · ${d.attempts} tries` : ""}
                    {d.status === "failed" ? ` · next try ${relativeTime(d.next_attempt_at)}` : ""}
                  </p>
                </div>
                {d.status === "failed" || d.status === "dead" ? (
                  <PendingButton size="sm" variant="outline" pending={retry.isPending && retry.variables === d.id} onClick={() => retry.mutate(d.id)}>
                    <RotateCw /> Send again
                  </PendingButton>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SecretDialog({ secret, onClose }: { secret: string | null; onClose: () => void }) {
  return (
    <Dialog open={!!secret} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Signing secret</DialogTitle>
          <DialogDescription>Copy it now; it&apos;s shown only once. Use it to check that requests really come from Workloop.</DialogDescription>
        </DialogHeader>
        {secret ? (
          <div className="space-y-3 text-[13px]">
            <CopyField value={secret} label="Signing secret" secret />
            <p>
              Each request has <code className="rounded bg-muted px-1 font-mono text-[12px]">X-Workloop-Timestamp</code> and{" "}
              <code className="rounded bg-muted px-1 font-mono text-[12px]">X-Workloop-Signature: sha256=…</code>. The signature is HMAC-SHA256 of{" "}
              <code className="rounded bg-muted px-1 font-mono text-[12px]">timestamp + &quot;.&quot; + raw body</code> with this secret, in hex. Reject requests older than 5 minutes.
            </p>
          </div>
        ) : null}
        <DialogFooter><Button onClick={onClose}>Done</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
