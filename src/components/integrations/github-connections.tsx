"use client";

import { useState } from "react";
import { AlertTriangle, CheckCircle2, CircleSlash, GitMerge, KeyRound, MoreHorizontal, Plus, RefreshCw, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { CopyField } from "./copy-field";
import { useConnections, useCreateConnection, useDeleteConnection, useRotateSecret, useUpdateConnection } from "./hooks";
import { PROVIDER_NAME, type Connection, type Delivery, type Provider } from "./types";

type Reveal = { title: string; payloadUrl: string; secret: string; provider: Provider };

/**
 * A project's GitHub or Bitbucket Cloud webhook connections (project admins), shown in
 * the Integrations side panel. Everything happens inside the panel: with nothing
 * connected it shows the form; "Add another" opens the form in place; after creating
 * one (or a new secret) the webhook's address and secret show in place too.
 */
export function GithubConnections({ projectKey, canManage, provider, startAdding = false }: {
  projectKey: string;
  canManage: boolean;
  provider: Provider;
  /** Show the form first (a card's shortcut). */
  startAdding?: boolean;
}) {
  const q = useConnections(projectKey, canManage);
  const create = useCreateConnection(projectKey);
  const [view, setView] = useState<"list" | "add" | Reveal>(startAdding ? "add" : "list");
  const host = PROVIDER_NAME[provider];
  const list = (q.data?.connections ?? []).filter((c) => (c.provider ?? "github") === provider);

  if (!canManage) return <p className="text-sm text-muted-foreground">Only project admins can connect repositories. Ask an admin of this project to set it up.</p>;
  if (q.isPending) return <div className="space-y-3"><Skeleton className="h-5 w-56" /><Skeleton className="h-24 w-full" /></div>;
  if (q.error) return <p className="text-sm text-destructive">{q.error.message}</p>;

  if (typeof view === "object") return <RevealView reveal={view} onDone={() => setView("list")} />;
  if (view === "add" || list.length === 0) {
    return (
      <AddForm
        provider={provider}
        pending={create.isPending}
        onCancel={list.length ? () => setView("list") : undefined}
        onCreate={async (b) => {
          const res = await create.mutateAsync(b).catch(() => null); // the hook shows the error
          if (res) setView({ title: "Repository connection created", payloadUrl: res.payload_url, secret: res.secret, provider: b.provider });
        }}
      />
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium">{list.length} {host} {list.length === 1 ? "repository" : "repositories"}</p>
        <Button size="sm" variant="outline" onClick={() => setView("add")}><Plus /> Add another</Button>
      </div>
      <ul className="divide-y rounded-lg border @container">
        {list.map((c) => (
          <ConnectionRow key={c.id} c={c} projectKey={projectKey} onReveal={setView} />
        ))}
      </ul>
    </div>
  );
}

/** Connect a repository: one webhook address and secret, made for this project. */
function AddForm({ provider, pending, onCreate, onCancel }: {
  provider: Provider;
  pending: boolean;
  onCreate: (b: { name: string | null; move_to_done_on_merge: boolean; done_on_fixes_commit: boolean; provider: Provider }) => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState("");
  const [move, setMove] = useState(true);
  const [fixes, setFixes] = useState(false);
  return (
    <form
      aria-label="Connect a repository"
      className="space-y-4 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void onCreate({ name: name.trim() || null, move_to_done_on_merge: move, done_on_fixes_commit: fixes, provider });
      }}
    >
      <div>
        <p className="text-[13px] font-semibold">Connect a {PROVIDER_NAME[provider]} repository</p>
        <p className="text-xs text-muted-foreground">Workloop makes a webhook address and a secret for one repository. You paste both into the repository&apos;s settings on {PROVIDER_NAME[provider]} next.</p>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="gh-name">Label <span className="font-normal text-muted-foreground">(optional)</span></Label>
        <Input id="gh-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="acme/web" maxLength={120} />
        <p className="text-xs text-muted-foreground">The repository name is filled in from the first delivery.</p>
      </div>
      <ToggleRow id="gh-move" checked={move} onChange={setMove} title="Move tickets to Done when the PR merges" hint="Uses the project's first Done status." />
      <ToggleRow id="gh-fixes" checked={fixes} onChange={setFixes} title={`Also on “fixes KEY-12” commits`} hint="Only commits pushed to the default branch." />
      <div className="flex justify-end gap-2">
        {onCancel ? <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button> : null}
        <PendingButton type="submit" pending={pending}>{pending ? "Creating…" : "Create connection"}</PendingButton>
      </div>
    </form>
  );
}

function ToggleRow({ id, checked, onChange, title, hint, disabled }: { id: string; checked: boolean; onChange: (v: boolean) => void; title: string; hint?: string; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <Label htmlFor={id} className="flex flex-col items-start gap-0.5 text-[13px] font-medium">
        {title}
        {hint ? <span className="text-xs font-normal text-muted-foreground">{hint}</span> : null}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} className="mt-0.5" />
    </div>
  );
}

function RevealView({ reveal, onDone }: { reveal: Reveal; onDone: () => void }) {
  return (
    <section aria-label={reveal.title} className="space-y-4 rounded-lg border p-4">
      <div>
        <p className="text-[13px] font-semibold">{reveal.title}</p>
        <p className="text-xs text-muted-foreground">Add this webhook to your repository on {PROVIDER_NAME[reveal.provider]}. The secret is shown only once.</p>
      </div>
          <div className="space-y-4">
            {reveal.provider === "bitbucket" ? (
              <ol className="space-y-3 text-[13px]">
                <Step n={1}>In Bitbucket, open the repository, choose <b>More actions (…)</b> next to its name, then <b>Settings</b>. Under <b>Workflow</b>, choose <b>Webhooks → Add webhook</b>, and give it a title such as Workloop.</Step>
                <Step n={2}>
                  <span className="mb-1.5 block"><b>URL</b></span>
                  <CopyField value={reveal.payloadUrl} label="URL" />
                </Step>
                <Step n={3}>
                  <span className="mb-1.5 block"><b>Secret</b></span>
                  <CopyField value={reveal.secret} label="Secret" secret />
                  <span className="mt-1.5 block text-xs text-muted-foreground">Paste this one; don&apos;t use Bitbucket&apos;s Generate secret button.</span>
                </Step>
                <Step n={4}>Under <b>Triggers</b>, choose <b>Choose from a full list of triggers</b> and tick <b>Repository → Push</b> and <b>Pull Request → Created, Updated, Merged, Declined</b>. Then <b>Save</b>.</Step>
                <Step n={5}>Put the ticket key in branch names, commit messages or pull request titles, for example <code className="rounded bg-muted px-1 font-mono text-[12px]">WL-12-fix-login</code>.</Step>
              </ol>
            ) : (
            <ol className="space-y-3 text-[13px]">
              <Step n={1}>In GitHub, open the repository, then <b>Settings → Webhooks → Add webhook</b>.</Step>
              <Step n={2}>
                <span className="mb-1.5 block"><b>Payload URL</b></span>
                <CopyField value={reveal.payloadUrl} label="Payload URL" />
              </Step>
              <Step n={3}>Content type: <b>application/json</b>.</Step>
              <Step n={4}>
                <span className="mb-1.5 block"><b>Secret</b></span>
                <CopyField value={reveal.secret} label="Secret" secret />
              </Step>
              <Step n={5}>Choose <b>Let me select individual events</b>, tick <b>Pull requests</b> and <b>Pushes</b>, keep <b>Active</b> ticked, then <b>Add webhook</b>. GitHub sends a ping, which shows below as connected.</Step>
            </ol>
            )}
            <div className="flex gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-800 dark:text-amber-300">
              <KeyRound className="mt-px size-3.5 shrink-0" />
              Copy the secret now. You won&apos;t see it again; if you lose it, generate a new one from the connection&apos;s menu.
            </div>
          </div>
      <div className="flex justify-end">
        <Button onClick={onDone}>I&apos;ve added the webhook</Button>
      </div>
    </section>
  );
}

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-2.5">
      <span className="mt-px flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-[11px] font-semibold tabular-nums">{n}</span>
      <div className="min-w-0 flex-1 leading-5">{children}</div>
    </li>
  );
}

function ConnectionRow({ c, projectKey, onReveal }: { c: Connection; projectKey: string; onReveal: (r: Reveal) => void }) {
  const update = useUpdateConnection(projectKey);
  const remove = useDeleteConnection(projectKey);
  const rotate = useRotateSecret();
  const busy = remove.isPending || rotate.isPending || update.isPending;
  const [confirm, setConfirm] = useState<"delete" | "rotate" | null>(null);
  const [showAll, setShowAll] = useState(false);
  const title = c.repo_full_name ?? c.name ?? "Repository";
  const host = PROVIDER_NAME[c.provider ?? "github"];
  const last = c.deliveries[0];
  const deliveries = showAll ? c.deliveries : c.deliveries.slice(0, 5);

  return (
    <li {...pendingProps(busy)} className={cn("p-4 md:p-5", pendingClass(remove.isPending))}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="truncate text-sm font-semibold">{title}</span>
            <Badge variant="outline" className="font-normal">{host}</Badge>
            {c.name && c.repo_full_name && c.name !== c.repo_full_name ? <span className="text-xs text-muted-foreground">{c.name}</span> : null}
            {!last ? (
              <Badge variant="outline" className="gap-1 font-normal text-muted-foreground"><CircleSlash className="size-3" /> Waiting for first delivery</Badge>
            ) : last.status === "error" ? (
              <Badge variant="outline" className="gap-1 border-red-500/30 font-normal text-red-700 dark:text-red-400"><XCircle className="size-3" /> Last delivery failed</Badge>
            ) : (
              <Badge variant="outline" className="gap-1 border-emerald-500/30 font-normal text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="size-3" /> Receiving</Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {c.refs_count} linked {c.refs_count === 1 ? "ref" : "refs"}
            {c.last_delivery_at ? <> · last delivery <time title={formatMoment(c.last_delivery_at)}>{relativeTime(c.last_delivery_at)}</time></> : null}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <PendingButton size="icon" variant="ghost" className="size-8" aria-label="Connection actions" pending={remove.isPending || rotate.isPending}><MoreHorizontal /></PendingButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setConfirm("rotate")}><RefreshCw /> Generate new secret</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirm("delete")}><Trash2 /> Remove connection</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 @3xl:grid-cols-2">
        <div className="space-y-3">
          <div>
            <p className="mb-1 text-xs font-medium text-muted-foreground">Payload URL</p>
            <CopyField value={c.payload_url} label="Payload URL" />
          </div>
          <div className="space-y-3 rounded-lg border p-3">
            <ToggleRow
              id={`move-${c.id}`}
              checked={c.move_to_done_on_merge}
              disabled={update.isPending}
              onChange={(v) => update.mutate({ c, patch: { move_to_done_on_merge: v } })}
              title="Move tickets to Done when the PR merges"
            />
            <ToggleRow
              id={`fixes-${c.id}`}
              checked={c.done_on_fixes_commit}
              disabled={update.isPending}
              onChange={(v) => update.mutate({ c, patch: { done_on_fixes_commit: v } })}
              title={`Also on “fixes ${projectKey}-12” commits`}
              hint="Default branch only"
            />
          </div>
        </div>
        <div className="min-w-0">
          <p className="mb-1 text-xs font-medium text-muted-foreground">Recent deliveries</p>
          {c.deliveries.length === 0 ? (
            <div className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
              {c.provider === "bitbucket"
                ? "Nothing yet. Push a commit or open a pull request with a ticket key and it shows up here. Deliveries with a wrong secret are rejected and only appear in Bitbucket's “View requests” for the webhook."
                : "Nothing yet. After you add the webhook, GitHub sends a ping that shows up here. Deliveries with a wrong secret are rejected and only appear in GitHub's own “Recent Deliveries” tab."}
            </div>
          ) : (
            <ul className="divide-y rounded-lg border">
              {deliveries.map((d) => <DeliveryRow key={d.id} d={d} />)}
              {c.deliveries.length > 5 ? (
                <li>
                  <button type="button" className="w-full px-3 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => setShowAll((s) => !s)}>
                    {showAll ? "Show fewer" : `Show ${c.deliveries.length - 5} more`}
                  </button>
                </li>
              ) : null}
            </ul>
          )}
        </div>
      </div>

      {confirm ? (
        <div role="alert" className="mt-3 flex flex-col gap-3 rounded-lg border border-dashed p-3 text-[13px] @lg:flex-row @lg:items-center">
          <p className="min-w-0 flex-1">
            <b>{confirm === "delete" ? `Remove ${title}?` : "Generate a new secret?"}</b>{" "}
            <span className="text-muted-foreground">
              {confirm === "delete"
                ? `New deliveries from this repository will be refused. Links already on tickets stay. Remember to delete the webhook on ${host} too.`
                : `The current secret stops working right away. You'll paste the new one into the webhook on ${host}.`}
            </span>
          </p>
          <div className="flex shrink-0 justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              size="sm"
              variant={confirm === "delete" ? "destructive" : "default"}
              onClick={async () => {
                const what = confirm;
                setConfirm(null);
                if (what === "delete") remove.mutate(c.id);
                else {
                  const r = await rotate.mutateAsync(c.id).catch(() => null); // the hook shows the error
                  if (r) onReveal({ title: "New webhook secret", payloadUrl: c.payload_url, secret: r.secret, provider: c.provider ?? "github" });
                }
              }}
            >
              {confirm === "delete" ? "Remove" : "Generate"}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

function DeliveryRow({ d }: { d: Delivery }) {
  const Icon = d.status === "ok" ? (d.moved ? GitMerge : CheckCircle2) : d.status === "error" ? AlertTriangle : CircleSlash;
  return (
    <li className="flex items-center gap-2 px-3 py-1.5 text-xs">
      <Icon
        className={cn(
          "size-3.5 shrink-0",
          d.status === "ok" ? "text-emerald-600 dark:text-emerald-400" : d.status === "error" ? "text-red-600 dark:text-red-400" : "text-muted-foreground",
        )}
      />
      <span className="shrink-0 font-medium">{d.event.replace("_", " ").replace("pullrequest", "pull request").replace("repo", "push")}{d.action && d.action !== "push" ? ` · ${d.action}` : ""}</span>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="min-w-0 flex-1 truncate text-muted-foreground">{d.message}</span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">{d.message}</TooltipContent>
      </Tooltip>
      <time className="shrink-0 text-muted-foreground tabular-nums" title={formatMoment(d.created_at)}>{relativeTime(d.created_at)}</time>
    </li>
  );
}
