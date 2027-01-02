"use client";

import { useState } from "react";
import { CheckCircle2, KeyRound, MoreHorizontal, Pencil, Plus, RotateCw, Send, Trash2, XCircle, History, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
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

type View = "list" | "add" | { edit: Channel } | { log: Channel } | { secret: string };

/**
 * Chat and webhook notifications for a project (one app's channels, in the Integrations
 * side panel) or a docs space (in its settings). Everything happens in place, with no
 * window on top: with nothing set up it shows the form; adding, editing, the delivery
 * log and a webhook's signing secret each replace the list until you're done.
 */
export function NotificationChannels({ scope, kind, startAdding = false }: {
  scope: Scope;
  /** Only this app's channels (the Integrations side panel). Without it, any app can be picked. */
  kind?: ChannelKind;
  /** Show the form first (a card's shortcut). */
  startAdding?: boolean;
}) {
  const q = useChannels(scope);
  const [view, setView] = useState<View>(startAdding ? "add" : "list");
  const canManage = q.data?.can_manage ?? false;
  const events = q.data?.events ?? [];
  const where = scope.project ? "project" : "space";
  const list = (q.data?.channels ?? []).filter((c) => !kind || c.kind === kind);
  const what = kind ? (kind === "webhook" ? "webhook" : `${KIND_NAME[kind]} channel`) : "channel";
  const back = () => setView("list");

  if (q.isPending) return <div className="space-y-3"><Skeleton className="h-5 w-56" /><Skeleton className="h-16 w-full" /></div>;
  if (q.error) return <p className="text-sm text-destructive">{q.error.message}</p>;
  if (!canManage) {
    return (
      <p className="text-sm text-muted-foreground">
        Only {where === "project" ? "people whose role can manage this project's integrations" : "admins of this space"} can set up notifications.
      </p>
    );
  }
  if (typeof view === "object") {
    if ("secret" in view) return <SecretView secret={view.secret} onDone={back} />;
    if ("edit" in view) return <EditForm channel={view.edit} scope={scope} events={events} onDone={back} />;
    return <LogView channel={view.log} events={events} onDone={back} />;
  }
  if (view === "add" || list.length === 0) {
    return (
      <AddForm
        scope={scope}
        events={events}
        kind={kind}
        onCancel={list.length ? back : undefined}
        onDone={(secret) => setView(secret ? { secret } : "list")}
      />
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-ui font-medium">{list.length} {list.length === 1 ? what : `${what}s`}</p>
        <Button size="sm" variant="outline" onClick={() => setView("add")}><Plus /> Add another</Button>
      </div>
      <ul className="divide-y rounded-lg border">
        {list.map((c) => (
          <ChannelRow key={c.id} c={c} scope={scope} events={events} onView={setView} />
        ))}
      </ul>
    </div>
  );
}

function eventsLabel(keys: string[], defs: EventDef[]) {
  if (!keys.length) return "No events picked";
  if (keys.length === defs.length) return "All updates";
  return defs.filter((d) => keys.includes(d.key)).map((d) => d.label).join(", ");
}

function ChannelRow({ c, scope, events, onView }: { c: Channel; scope: Scope; events: EventDef[]; onView: (v: View) => void }) {
  const update = useUpdateChannel(scope);
  const test = useTestChannel(scope);
  const remove = useDeleteChannel(scope);
  const rotate = useRotateChannelSecret();
  const [confirm, setConfirm] = useState(false);
  const busy = update.isPending || test.isPending || remove.isPending || rotate.isPending;
  return (
    <li className={cn("p-4", pendingClass(busy))} {...pendingProps(busy)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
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
          pending={update.isPending && update.variables?.c.id === c.id}
          onCheckedChange={(v) => update.mutate({ c, patch: { enabled: v } })}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="icon" variant="ghost" className="size-8" aria-label={`More for ${c.name}`}><MoreHorizontal /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => onView({ edit: c })}><Pencil /> Edit</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => onView({ log: c })}><History /> Delivery log</DropdownMenuItem>
            {c.kind === "webhook" ? (
              <DropdownMenuItem onSelect={() => rotate.mutate(c.id, { onSuccess: (r) => onView({ secret: r.signing_secret }) })}><KeyRound /> New signing secret</DropdownMenuItem>
            ) : null}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirm(true)}><Trash2 /> Remove</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      </div>
      {confirm ? (
        <div role="alert" className="mt-3 flex flex-col gap-3 rounded-xl border border-dashed p-3 text-ui sm:flex-row sm:items-center">
          <p className="min-w-0 flex-1">
            <b>Remove {c.name}?</b>{" "}
            <span className="text-muted-foreground">Workloop stops posting there and deletes the saved address and delivery log. The webhook itself stays in {KIND_NAME[c.kind]} until you delete it there.</span>
          </p>
          <div className="flex shrink-0 justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button size="sm" variant="destructive" onClick={() => { setConfirm(false); remove.mutate(c.id); }}>Remove</Button>
          </div>
        </div>
      ) : null}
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
      <>Each request is signed. After you save, you get a signing secret to check the <code className="rounded bg-muted px-1 font-mono text-2xs">X-Workloop-Signature</code> header.</>,
    ],
  };
  return (
    <ol className="space-y-1.5 rounded-lg bg-muted/50 p-3 text-ui">
      {steps[kind].map((s, i) => (
        <li key={i} className="flex gap-2">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-background text-2xs font-medium ring-1 ring-border">{i + 1}</span>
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
            <label key={e.key} htmlFor={id} className="flex items-center gap-2 text-ui">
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

/** A shared frame for the forms and views that replace the list: a title, a line, the content and its buttons. */
function InPlace({ title, text, label, children }: { title: string; text?: React.ReactNode; label?: string; children: React.ReactNode }) {
  return (
    <section aria-label={label ?? title} className="space-y-4 rounded-xl border p-4">
      <div>
        <p className="text-ui font-semibold">{title}</p>
        {text ? <p className="text-xs text-muted-foreground">{text}</p> : null}
      </div>
      {children}
    </section>
  );
}

function AddForm({ scope, events, kind: fixed, onCancel, onDone }: {
  scope: Scope; events: EventDef[]; kind?: ChannelKind; onCancel?: () => void; onDone: (secret: string | null) => void;
}) {
  const create = useCreateChannel(scope);
  const [kind, setKind] = useState<ChannelKind>(fixed ?? "slack");
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<string[] | null>(null);
  const defaults = scope.project ? DEFAULT_PROJECT_EVENTS : events.map((e) => e.key);
  const value = picked ?? defaults;
  const title = fixed ? (fixed === "webhook" ? "Add a webhook" : `Add a ${KIND_NAME[fixed]} channel`) : "Add a notification channel";
  return (
    <InPlace title={title} text="Workloop keeps the address encrypted and never shows it again.">
      <form
        aria-label={title}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(
            { kind, name: name.trim() || KIND_NAME[kind], url: url.trim(), events: value },
            { onSuccess: (r) => onDone(r.signing_secret ?? null) },
          );
        }}
      >
        {fixed ? null : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup" aria-label="App">
            {KINDS.map((k) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={kind === k}
                onClick={() => setKind(k)}
                className={cn(
                  "flex items-start gap-2.5 rounded-xl border px-3 py-2 text-left text-ui transition-colors hover:bg-accent/50",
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
        )}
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
        <div className="flex justify-end gap-2">
          {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button> : null}
          <PendingButton type="submit" pending={create.isPending} disabled={!url.trim() || value.length === 0}>{kind === "webhook" ? "Add webhook" : "Add channel"}</PendingButton>
        </div>
      </form>
    </InPlace>
  );
}

function EditForm({ channel, scope, events, onDone }: { channel: Channel; scope: Scope; events: EventDef[]; onDone: () => void }) {
  const update = useUpdateChannel(scope);
  const [name, setName] = useState(channel.name);
  const [url, setUrl] = useState("");
  const [picked, setPicked] = useState<string[]>(channel.events);
  return (
    <InPlace title={`Edit ${channel.name}`} text={`${KIND_NAME[channel.kind]} · ${channel.url_hint}`}>
      <form
        aria-label={`Edit ${channel.name}`}
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          update.mutate(
            { c: channel, patch: { name: name.trim(), events: picked, ...(url.trim() ? { url: url.trim() } : {}) } },
            { onSuccess: onDone },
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
        <div className="flex justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
          <PendingButton type="submit" pending={update.isPending} disabled={picked.length === 0}>Save</PendingButton>
        </div>
      </form>
    </InPlace>
  );
}

const STATUS: Record<string, { label: string; className: string }> = {
  sent: { label: "Sent", className: "text-muted-foreground" },
  pending: { label: "Waiting", className: "text-muted-foreground" },
  sending: { label: "Sending", className: "text-muted-foreground" },
  failed: { label: "Will retry", className: "text-warning" },
  dead: { label: "Stopped", className: "text-destructive" },
};

function LogView({ channel, events, onDone }: { channel: Channel; events: EventDef[]; onDone: () => void }) {
  const q = useDeliveries(channel.id);
  const retry = useRetryDelivery(channel.id);
  const label = (k: string) => events.find((e) => e.key === k)?.label ?? k;
  return (
    <InPlace title={`Delivery log: ${channel.name}`} text="The last 50 deliveries. Failed ones retry after 1, 5 and 30 minutes, then after 2 hours, and then stop.">
      {q.isPending ? (
        <Skeleton className="h-24 w-full" />
      ) : !q.data?.deliveries.length ? (
        <p className="py-4 text-center text-sm text-muted-foreground">Nothing sent yet. Use Send test, or make a change that matches the picked updates.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {q.data.deliveries.map((d) => (
            <li key={d.id} className="flex items-start gap-3 px-3 py-2.5 text-ui">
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
      <div className="flex justify-end"><Button variant="outline" onClick={onDone}>Back</Button></div>
    </InPlace>
  );
}

function SecretView({ secret, onDone }: { secret: string; onDone: () => void }) {
  return (
    <InPlace title="Signing secret" text="Copy it now; it's shown only once. Use it to check that requests really come from Workloop.">
      <div className="space-y-3 text-ui">
        <CopyField value={secret} label="Signing secret" secret />
        <p>
          Each request has <code className="rounded bg-muted px-1 font-mono text-xs">X-Workloop-Timestamp</code> and{" "}
          <code className="rounded bg-muted px-1 font-mono text-xs">X-Workloop-Signature: sha256=…</code>. The signature is HMAC-SHA256 of{" "}
          <code className="rounded bg-muted px-1 font-mono text-xs">timestamp + &quot;.&quot; + raw body</code> with this secret, in hex. Reject requests older than 5 minutes.
        </p>
      </div>
      <div className="flex justify-end"><Button onClick={onDone}>Done</Button></div>
    </InPlace>
  );
}
