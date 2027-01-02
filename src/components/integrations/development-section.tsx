"use client";

import { ButtonSpinner } from "@/components/common/pending-button";

import { useState, type ReactNode } from "react";
import { ChevronRight, ExternalLink, GitBranch, GitCommitHorizontal, GitMerge, GitPullRequest, GitPullRequestClosed, Pencil, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { TicketRowsSkeleton } from "@/components/app/skeletons";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PendingDot } from "@/components/common/pending";
import { branchName } from "./branch-name";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { CopyField } from "./copy-field";
import { useGitRefs, useUnlinkRef } from "./hooks";
import { groupCommitsByDay } from "./group-commits";
import type { GitRef } from "./types";

type PrState = "open" | "merged" | "closed";

const STATE: Record<PrState, { label: string; icon: typeof GitPullRequest; text: string; pill: string }> = {
  open: { label: "Open", icon: GitPullRequest, text: "text-success", pill: "border-success/30 bg-success/10 text-success" },
  merged: { label: "Merged", icon: GitMerge, text: "text-status-review", pill: "border-status-review/30 bg-status-review/10 text-status-review" },
  closed: { label: "Closed", icon: GitPullRequestClosed, text: "text-destructive", pill: "border-destructive/30 bg-destructive/10 text-destructive" },
};

type DevProps = { itemId: string; itemKey: string; title: string; prUrl: string | null; canEdit: boolean; onSavePrUrl: (v: string | null) => void; prUrlPending?: boolean };

/** The hand-pasted PR link, unless a webhook already linked the same pull request. */
function manualLink(prUrl: string | null, prs: GitRef[]) {
  return prUrl && /^https:\/\//.test(prUrl) && !prs.some((p) => p.url === prUrl) ? prUrl : null;
}

function split(refs: GitRef[] | undefined) {
  const all = refs ?? [];
  return {
    prs: all.filter((r) => r.kind === "pr"),
    branches: all.filter((r) => r.kind === "branch"),
    commits: all.filter((r) => r.kind === "commit"),
  };
}

type Tab = "prs" | "branches" | "commits";

/**
 * Ticket side column › Development: its own block under Properties, with one line each for the
 * linked pull requests, branches and commits (from GitHub or Bitbucket webhooks). Each line
 * opens the side panel on its tab.
 */
export function DevelopmentBlock(props: DevProps) {
  const { data: refs, isPending } = useGitRefs(props.itemId);
  const [tab, setTab] = useState<Tab | null>(null);
  const { prs, branches, commits } = split(refs);
  const manual = manualLink(props.prUrl, prs);
  const count = (s: PrState) => prs.filter((p) => (p.state ?? "open") === s).length;
  const prCount = prs.length + (manual ? 1 : 0);
  const empty = prCount + branches.length + commits.length === 0;

  return (
    <section className="mt-3 border-t pt-3" aria-label="Development">
      <div className="flex items-center justify-between px-2 pb-1.5">
        <h3 className="flex items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
          Development <PendingDot show={!!props.prUrlPending} />
        </h3>
        {!isPending && !empty ? (
          <button type="button" className="text-xs text-muted-foreground hover:text-foreground" onClick={() => setTab(prCount ? "prs" : branches.length ? "branches" : "commits")}>
            Details
          </button>
        ) : null}
      </div>
      {isPending ? (
        <div className="space-y-1.5 px-2 py-1"><Skeleton className="h-5 w-40" /><Skeleton className="h-5 w-28" /></div>
      ) : empty ? (
        <button type="button" onClick={() => setTab("prs")} className="flex w-full flex-col gap-0.5 rounded-md px-2 py-1.5 text-left hover:bg-accent">
          <span className="flex items-center gap-2 text-sm text-muted-foreground"><GitBranch className="size-4" /> {props.canEdit ? "Start work" : "Nothing linked yet"}</span>
          <span className="pl-6 text-xs text-muted-foreground">Mention {props.itemKey} in a branch, commit or pull request.</span>
        </button>
      ) : (
        <div className="space-y-0.5">
          {prCount ? (
            <Line icon={prs.length ? STATE[count("open") ? "open" : count("merged") ? "merged" : "closed"].icon : GitPullRequest} iconClass={prs.length ? STATE[count("open") ? "open" : count("merged") ? "merged" : "closed"].text : "text-success"} onClick={() => setTab("prs")}>
              <span className="flex min-w-0 flex-col">
                <span>{prCount} pull request{prCount === 1 ? "" : "s"}</span>
                {prs.length ? (
                  <span className="truncate text-xs">
                    {(["open", "merged", "closed"] as const)
                      .filter((s) => count(s))
                      .map((s, i) => (
                        <span key={s}>
                          {i ? <span className="text-muted-foreground"> · </span> : null}
                          <span className={STATE[s].text}>{count(s)} {STATE[s].label.toLowerCase()}</span>
                        </span>
                      ))}
                  </span>
                ) : null}
              </span>
            </Line>
          ) : null}
          {branches.length ? <Line icon={GitBranch} onClick={() => setTab("branches")}>{branches.length} branch{branches.length === 1 ? "" : "es"}</Line> : null}
          {commits.length ? (
            <Line icon={GitCommitHorizontal} onClick={() => setTab("commits")}>
              {commits.length} commit{commits.length === 1 ? "" : "s"}
              <span className="ml-auto text-xs whitespace-nowrap text-muted-foreground">{relativeTime(latest(commits))}</span>
            </Line>
          ) : null}
        </div>
      )}
      <DevelopmentSheet {...props} tab={tab ?? "prs"} onTab={setTab} open={tab !== null} onOpenChange={(v) => !v && setTab(null)} refs={refs} isPending={isPending} />
    </section>
  );
}

function latest(refs: GitRef[]) {
  return refs.reduce((m, r) => (r.created_at > m ? r.created_at : m), refs[0]?.created_at ?? "");
}

function Line({ icon: Icon, iconClass, onClick, children }: { icon: typeof GitBranch; iconClass?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="group flex min-h-8 w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm tabular-nums hover:bg-accent">
      <Icon className={cn("size-4 shrink-0 text-muted-foreground", iconClass)} />
      {children}
      <ChevronRight className="ml-auto size-3.5 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
    </button>
  );
}

function DevelopmentSheet({ itemId, itemKey, title, prUrl, canEdit, onSavePrUrl, open, onOpenChange, tab, onTab, refs, isPending }: DevProps & { open: boolean; onOpenChange: (v: boolean) => void; tab: Tab; onTab: (t: Tab) => void; refs: GitRef[] | undefined; isPending: boolean }) {
  const unlink = useUnlinkRef(itemId);
  const { prs, branches, commits } = split(refs);
  const manual = manualLink(prUrl, prs);
  const onUnlink = (r: GitRef) => unlink.mutate(r.id);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <SheetHeader className="border-b p-4 md:px-5">
          <SheetTitle className="flex items-center gap-2"><GitBranch className="size-4" /> Development</SheetTitle>
          <SheetDescription>Pull requests, branches and commits that mention {itemKey}.</SheetDescription>
        </SheetHeader>
        <div className="space-y-5 p-4 md:p-5">
          {isPending ? (
            <TicketRowsSkeleton rows={3} />
          ) : (
            <Tabs value={tab} onValueChange={(v) => onTab(v as Tab)}>
              <TabsList className="w-full">
                <TabsTrigger value="prs">Pull requests <Count n={prs.length + (manual ? 1 : 0)} /></TabsTrigger>
                <TabsTrigger value="branches">Branches <Count n={branches.length} /></TabsTrigger>
                <TabsTrigger value="commits">Commits <Count n={commits.length} /></TabsTrigger>
              </TabsList>

              <TabsContent value="prs" className="mt-4 space-y-4">
                {(["open", "merged", "closed"] as const).map((s) => {
                  const list = prs.filter((p) => (p.state ?? "open") === s);
                  return list.length ? (
                    <Group key={s} title={STATE[s].label} count={list.length}>
                      <ByRepo refs={list} render={(r) => <PrRow key={r.id} r={r} canEdit={canEdit} pending={unlink.isPending && unlink.variables === r.id} onUnlink={() => onUnlink(r)} />} />
                    </Group>
                  ) : null;
                })}
                {manual ? (
                  <Group title="Linked by hand" count={1}>
                    <ul className="divide-y overflow-hidden rounded-lg border">
                      <li className="flex items-center gap-2.5 px-3 py-2.5 text-ui">
                        <GitPullRequest className="size-4 shrink-0 text-muted-foreground" />
                        <a href={manual} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 truncate hover:underline">{manual.replace(/^https:\/\//, "")}</a>
                      </li>
                    </ul>
                  </Group>
                ) : null}
                {!prs.length && !manual ? <EmptyNote itemKey={itemKey} what="a pull request title or its branch" /> : null}
                <PrLinkField key={prUrl ?? ""} value={prUrl} disabled={!canEdit} onSave={onSavePrUrl} />
              </TabsContent>

              <TabsContent value="branches" className="mt-4 space-y-4">
                {branches.length ? (
                  <ByRepo
                    refs={branches}
                    render={(r) => (
                      <RefRow key={r.id} r={r} icon={<GitBranch className="size-4 text-muted-foreground" />} canEdit={canEdit} pending={unlink.isPending && unlink.variables === r.id} onUnlink={() => onUnlink(r)}>
                        <span className="font-mono text-xs">{r.title}</span>
                        {r.state === "closed" ? <span className="ml-1.5 text-xs text-muted-foreground">deleted</span> : null}
                      </RefRow>
                    )}
                  />
                ) : (
                  <EmptyNote itemKey={itemKey} what="a branch name" />
                )}
              </TabsContent>

              <TabsContent value="commits" className="mt-4 space-y-4">
                {commits.length ? (
                  groupCommitsByDay(commits).map(([day, list]) => (
                    <Group key={day} title={day} count={list.length}>
                      <ByRepo
                        refs={list}
                        render={(r) => (
                          <RefRow key={r.id} r={r} icon={<GitCommitHorizontal className="size-4 text-muted-foreground" />} canEdit={canEdit} pending={unlink.isPending && unlink.variables === r.id} onUnlink={() => onUnlink(r)}>
                            <code className="mr-1.5 text-2xs text-muted-foreground">{r.sha?.slice(0, 7)}</code>
                            {r.title}
                          </RefRow>
                        )}
                      />
                    </Group>
                  ))
                ) : (
                  <EmptyNote itemKey={itemKey} what="a commit message" />
                )}
              </TabsContent>
            </Tabs>
          )}

          <section className="space-y-1.5 border-t pt-4">
            <h3 className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Start work</h3>
            <p className="text-xs text-muted-foreground">Make a branch with this name, or mention {itemKey} in a commit or pull request, and it shows up here.</p>
            <CopyField value={branchName(itemKey, title)} label="Branch name" />
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Count({ n }: { n: number }) {
  return <span className="ml-1 rounded-full bg-foreground/[0.07] px-1.5 text-2xs tabular-nums text-muted-foreground">{n}</span>;
}

function Group({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">
        {title} <span className="font-normal tabular-nums">{count}</span>
      </h3>
      {children}
    </section>
  );
}

/** One list, or one list per repository when the refs come from more than one. */
function ByRepo({ refs, render }: { refs: GitRef[]; render: (r: GitRef) => ReactNode }) {
  const repos = [...new Set(refs.map((r) => r.repo ?? ""))];
  if (repos.length <= 1) return <ul className="divide-y overflow-hidden rounded-lg border">{refs.map(render)}</ul>;
  return (
    <div className="space-y-2">
      {repos.map((repo) => (
        <div key={repo} className="space-y-1">
          <p className="font-mono text-2xs text-muted-foreground">{repo || "Other"}</p>
          <ul className="divide-y overflow-hidden rounded-lg border">{refs.filter((r) => (r.repo ?? "") === repo).map(render)}</ul>
        </div>
      ))}
    </div>
  );
}

function EmptyNote({ itemKey, what }: { itemKey: string; what: string }) {
  return (
    <p className="rounded-xl border border-dashed px-3 py-4 text-center text-ui text-muted-foreground">
      Nothing yet. Put <code className="rounded bg-muted px-1 font-mono text-xs">{itemKey}</code> in {what} and it shows up here.
    </p>
  );
}

function PrLinkField({ value, disabled, onSave }: { value: string | null; disabled: boolean; onSave: (v: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  if (disabled) return null;
  if (!editing) {
    return (
      <button type="button" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground" onClick={() => setEditing(true)}>
        <Pencil className="size-3" /> {value ? "Change the pull request link" : "Paste a pull request link by hand"}
      </button>
    );
  }
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const v = draft.trim();
        if (v && !/^https?:\/\/\S+$/i.test(v)) {
          toast.error("Paste a full link starting with https://");
          return;
        }
        setEditing(false);
        if ((v || null) !== value) onSave(v || null);
      }}
    >
      <Input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} placeholder="https://github.com/…/pull/42" className="h-8" aria-label="Pull request link" />
      <Button type="submit" size="sm">Save</Button>
    </form>
  );
}

function PrRow({ r, canEdit, onUnlink, pending }: { r: GitRef; canEdit: boolean; onUnlink: () => void; pending?: boolean }) {
  const st = STATE[r.state ?? "open"];
  return (
    <RefRow r={r} canEdit={canEdit} pending={pending} onUnlink={onUnlink} icon={<st.icon className={cn("size-4", st.text)} />}
      badge={<span className={cn("inline-flex h-5 shrink-0 items-center rounded-full border px-1.5 text-2xs font-medium", st.pill)}>{st.label}</span>}>
      <span className="mr-1 text-muted-foreground">#{r.number}</span>
      {r.title}
    </RefRow>
  );
}

function RefRow({ r, icon, badge, children, canEdit, onUnlink, pending }: { r: GitRef; icon: ReactNode; badge?: ReactNode; children: ReactNode; canEdit: boolean; onUnlink: () => void; pending?: boolean }) {
  const body = <span className="line-clamp-2 min-w-0 break-words">{children}</span>;
  return (
    <li className="group flex items-start gap-2.5 px-3 py-2.5 text-ui">
      <span className="mt-0.5 flex shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        {r.url ? (
          <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex max-w-full items-start gap-1 hover:underline">
            {body}
            <ExternalLink className="mt-1 size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
          </a>
        ) : body}
        <p className="mt-0.5 truncate text-xs text-muted-foreground" title={formatMoment(r.updated_at)}>
          {[r.author, relativeTime(r.updated_at), r.kind !== "branch" ? r.branch : null].filter(Boolean).join(" · ")}
        </p>
      </div>
      {badge}
      {canEdit ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon" variant="ghost" className={cn("size-6 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-60", pending && "opacity-100")} aria-label="Unlink" disabled={pending} aria-busy={pending || undefined} onClick={onUnlink}>
              {pending ? <ButtonSpinner className="size-3.5" /> : <X className="size-3.5" />}
            </Button>
          </TooltipTrigger>
          <TooltipContent>Unlink from this ticket</TooltipContent>
        </Tooltip>
      ) : null}
    </li>
  );
}
