"use client";

import { BrandTile } from "./brand-logo";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, CircleSlash, GitMerge, KeyRound, MoreHorizontal, Plus, RefreshCw, Trash2, Webhook, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { Badge } from "@/components/ui/badge";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { CopyField } from "./copy-field";
import { useConnections, useCreateConnection, useDeleteConnection, useRotateSecret, useUpdateConnection } from "./hooks";
import { PROVIDER_NAME, type Connection, type Delivery, type Provider } from "./types";

type Reveal = { title: string; payloadUrl: string; secret: string; provider: Provider };

/**
 * Project integrations: GitHub and Bitbucket Cloud webhook connections (project admins).
 * With `provider`, it lists only that host's repositories, as in the Integrations side panel
 * (`embedded` drops the card frame and header there).
 */
export function GithubConnections({ projectKey, canManage, provider, embedded = false, startAdding = false, onAddClosed }: {
  projectKey: string;
  canManage: boolean;
  provider?: Provider;
  embedded?: boolean;
  /** Opens "Connect a repository" straight away (a card's Set up button). */
  startAdding?: boolean;
  onAddClosed?: () => void;
}) {
  const q = useConnections(projectKey, canManage);
  const create = useCreateConnection(projectKey);
  const [addingHere, setAddingHere] = useState(false);
  const adding = addingHere || (canManage && startAdding);
  const setAdding = (o: boolean) => {
    setAddingHere(o);
    if (!o) onAddClosed?.();
  };
  const [reveal, setReveal] = useState<Reveal | null>(null);
  const host = provider ? PROVIDER_NAME[provider] : "GitHub or Bitbucket";
  const list = (q.data?.connections ?? []).filter((c) => !provider || (c.provider ?? "github") === provider);

  const body = !canManage ? (
    <p className={cn("text-sm text-muted-foreground", !embedded && "p-5")}>Only project admins can connect repositories. Ask an admin of this project to set it up.</p>
  ) : q.isPending ? (
    <div className={cn("space-y-3", !embedded && "p-5")}>
      <Skeleton className="h-5 w-56" />
      <Skeleton className="h-24 w-full" />
    </div>
  ) : q.error ? (
    <p className={cn("text-sm text-destructive", !embedded && "p-5")}>{q.error.message}</p>
  ) : list.length === 0 ? (
    <Empty className={cn("py-10", embedded ? "rounded-lg border" : "border-0")}>
      <EmptyHeader>
        <EmptyMedia variant="icon"><Webhook /></EmptyMedia>
        <EmptyTitle>No {provider ? `${host} repositories` : "repositories"} connected</EmptyTitle>
        <EmptyDescription>Create a webhook connection, then paste its address and secret into your repo&apos;s settings on {host}.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button size="sm" onClick={() => setAdding(true)}><Plus /> Connect a repository</Button>
      </EmptyContent>
    </Empty>
  ) : (
    <ul className={cn("divide-y @container", embedded && "rounded-lg border")}>
      {list.map((c) => (
        <ConnectionRow key={c.id} c={c} projectKey={projectKey} onReveal={setReveal} />
      ))}
    </ul>
  );

  const dialogs = (
    <>
      <AddDialog
        key={provider ?? "github"}
        initialProvider={provider ?? "github"}
        open={adding}
        onOpenChange={setAdding}
        pending={create.isPending}
        onCreate={async (b) => {
          const res = await create.mutateAsync(b).catch(() => null); // the hook shows the error
          if (!res) return;
          setAdding(false);
          setReveal({ title: "Repository connection created", payloadUrl: res.payload_url, secret: res.secret, provider: b.provider });
        }}
      />
      <RevealDialog reveal={reveal} onClose={() => setReveal(null)} />
    </>
  );

  if (embedded) {
    return (
      <div className="space-y-3">
        {canManage && list.length > 0 ? (
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-medium">{list.length} {list.length === 1 ? "repository" : "repositories"}</p>
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}><Plus /> Add another</Button>
          </div>
        ) : null}
        {body}
        {dialogs}
      </div>
    );
  }

  return (
    <section className="rounded-xl border bg-card">
      <header className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-start sm:justify-between md:p-5">
        <div className="flex min-w-0 gap-3">
          <span className="flex shrink-0 -space-x-2">
            <BrandTile brand="github" className="size-9" />
            <BrandTile brand="bitbucket" className="size-9" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold">GitHub and Bitbucket</h2>
            <p className="text-sm text-muted-foreground">
              Link commits, branches and pull requests to tickets when they mention a key like <code className="rounded bg-muted px-1 font-mono text-[12px]">{projectKey}-12</code>. Each repo
              sends a webhook to Workloop; no app to install. Works with GitHub and Bitbucket Cloud.
            </p>
          </div>
        </div>
        {canManage && list.length > 0 ? (
          <Button size="sm" onClick={() => setAdding(true)} className="shrink-0">
            <Plus /> Add repository
          </Button>
        ) : null}
      </header>
      {body}
      {dialogs}
    </section>
  );
}

function AddDialog({ open, onOpenChange, pending, onCreate, initialProvider }: {
  open: boolean; onOpenChange: (o: boolean) => void; pending: boolean; initialProvider: Provider;
  onCreate: (b: { name: string | null; move_to_done_on_merge: boolean; done_on_fixes_commit: boolean; provider: Provider }) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [provider, setProvider] = useState<Provider>(initialProvider);
  const [move, setMove] = useState(true);
  const [fixes, setFixes] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Connect a repository</DialogTitle>
          <DialogDescription>We&apos;ll create a webhook address and a secret for one repository.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void onCreate({ name: name.trim() || null, move_to_done_on_merge: move, done_on_fixes_commit: fixes, provider }).then(() => setName(""));
          }}
        >
          <div className="space-y-1.5">
            <Label>Where is the repository?</Label>
            <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Code host">
              {(["github", "bitbucket"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={provider === p}
                  onClick={() => setProvider(p)}
                  className={cn(
                    "rounded-lg border px-3 py-2 text-left text-[13px] transition-colors hover:bg-accent/50",
                    provider === p && "border-foreground bg-accent/40 font-medium",
                  )}
                >
                  {PROVIDER_NAME[p]}
                  <span className="block text-xs font-normal text-muted-foreground">{p === "github" ? "github.com" : "Bitbucket Cloud"}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gh-name">Label <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input id="gh-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="acme/web" maxLength={120} />
            <p className="text-xs text-muted-foreground">The repository name is filled in from the first delivery.</p>
          </div>
          <ToggleRow id="gh-move" checked={move} onChange={setMove} title="Move tickets to Done when the PR merges" hint="Uses the project's first Done status." />
          <ToggleRow id="gh-fixes" checked={fixes} onChange={setFixes} title={`Also on “fixes KEY-12” commits`} hint="Only commits pushed to the default branch." />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <PendingButton type="submit" pending={pending}>{pending ? "Creating…" : "Create connection"}</PendingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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

function RevealDialog({ reveal, onClose }: { reveal: Reveal | null; onClose: () => void }) {
  return (
    <Dialog open={!!reveal} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg" onInteractOutside={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{reveal?.title}</DialogTitle>
          <DialogDescription>Add this webhook to your repository on {reveal ? PROVIDER_NAME[reveal.provider] : "GitHub"}. The secret is shown only once.</DialogDescription>
        </DialogHeader>
        {reveal ? (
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
        ) : null}
        <DialogFooter>
          <Button onClick={onClose}>I&apos;ve added the webhook</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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

      <AlertDialog open={confirm !== null} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "delete" ? `Remove ${title}?` : "Generate a new secret?"}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "delete"
                ? `New deliveries from this repository will be refused. Links already on tickets stay. Remember to delete the webhook on ${host} too.`
                : `The current secret stops working right away. You'll need to paste the new one into the webhook on ${host}.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={confirm === "delete" ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
              onClick={async () => {
                if (confirm === "delete") remove.mutate(c.id);
                else {
                  const r = await rotate.mutateAsync(c.id).catch(() => null); // the hook shows the error
                  if (r) onReveal({ title: "New webhook secret", payloadUrl: c.payload_url, secret: r.secret, provider: c.provider ?? "github" });
                }
              }}
            >
              {confirm === "delete" ? "Remove" : "Generate"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
