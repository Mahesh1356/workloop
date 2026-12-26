"use client";

import { useState } from "react";
import { ExternalLink, GitBranch, GitCommitHorizontal, GitMerge, GitPullRequest, GitPullRequestClosed, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Section } from "@/components/items/relations";
import { branchName } from "./branch-name";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { CopyField } from "./copy-field";
import { useGitRefs, useUnlinkRef } from "./hooks";
import type { GitRef } from "./types";

const STATE = {
  open: { label: "Open", icon: GitPullRequest, className: "border-success/30 bg-success/10 text-success" },
  merged: { label: "Merged", icon: GitMerge, className: "border-status-review/30 bg-status-review/10 text-status-review" },
  closed: { label: "Closed", icon: GitPullRequestClosed, className: "border-destructive/30 bg-destructive/10 text-destructive" },
} as const;

/**
 * Ticket "Development" section: linked pull requests, branches and commits from GitHub or Bitbucket
 * webhooks, the manually pasted PR link, and a suggested branch name to copy.
 */
export function DevelopmentSection({ itemId, itemKey, title, prUrl, canEdit }: { itemId: string; itemKey: string; title: string; prUrl: string | null; canEdit: boolean }) {
  const { data: refs, isPending } = useGitRefs(itemId);
  const unlink = useUnlinkRef(itemId);
  const [allCommits, setAllCommits] = useState(false);
  const prs = (refs ?? []).filter((r) => r.kind === "pr");
  const branches = (refs ?? []).filter((r) => r.kind === "branch");
  const commits = (refs ?? []).filter((r) => r.kind === "commit");
  const manual = prUrl && /^https:\/\//.test(prUrl) && !prs.some((p) => p.url === prUrl) ? prUrl : null;
  const suggested = branchName(itemKey, title);
  const count = prs.length + branches.length + commits.length + (manual ? 1 : 0);

  return (
    <Section title="Development" count={count || undefined}>
      <div className="space-y-3">
        {isPending ? (
          <Skeleton className="h-9 w-full" />
        ) : count === 0 ? (
          <p className="text-ui text-muted-foreground">
            Mention <code className="rounded bg-muted px-1 font-mono text-xs">{itemKey}</code> in a branch, commit or pull request title and it shows up here.
          </p>
        ) : (
          <ul className="divide-y overflow-hidden rounded-lg border">
            {prs.map((r) => <PrRow key={r.id} r={r} canEdit={canEdit} onUnlink={() => unlink.mutate(r.id)} />)}
            {manual ? (
              <li className="flex items-center gap-2.5 px-3 py-2 text-ui">
                <GitPullRequest className="size-4 shrink-0 text-muted-foreground" />
                <a href={manual} target="_blank" rel="noopener noreferrer nofollow" className="min-w-0 flex-1 truncate hover:underline">{manual.replace(/^https:\/\//, "")}</a>
                <span className="shrink-0 text-xs text-muted-foreground">Linked by hand</span>
              </li>
            ) : null}
            {branches.map((r) => (
              <RefRow key={r.id} r={r} icon={<GitBranch className="size-4 text-muted-foreground" />} canEdit={canEdit} onUnlink={() => unlink.mutate(r.id)}>
                <span className="font-mono text-xs">{r.title}</span>
                {r.state === "closed" ? <span className="ml-1.5 text-xs text-muted-foreground">deleted</span> : null}
              </RefRow>
            ))}
            {(allCommits ? commits : commits.slice(0, 5)).map((r) => (
              <RefRow key={r.id} r={r} icon={<GitCommitHorizontal className="size-4 text-muted-foreground" />} canEdit={canEdit} onUnlink={() => unlink.mutate(r.id)}>
                <code className="mr-1.5 text-2xs text-muted-foreground">{r.sha?.slice(0, 7)}</code>
                {r.title}
              </RefRow>
            ))}
            {commits.length > 5 ? (
              <li>
                <button type="button" className="w-full px-3 py-1.5 text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => setAllCommits((v) => !v)}>
                  {allCommits ? "Show fewer commits" : `Show ${commits.length - 5} more commits`}
                </button>
              </li>
            ) : null}
          </ul>
        )}
        <div>
          <p className="mb-1 text-xs text-muted-foreground">Branch name</p>
          <CopyField value={suggested} label="Branch name" className="max-w-md" />
        </div>
      </div>
    </Section>
  );
}

function PrRow({ r, canEdit, onUnlink }: { r: GitRef; canEdit: boolean; onUnlink: () => void }) {
  const st = STATE[r.state ?? "open"];
  return (
    <RefRow r={r} canEdit={canEdit} onUnlink={onUnlink} icon={<st.icon className={cn("size-4", st.className.split(" ").filter((c) => c.startsWith("text-") || c.startsWith("dark:text-")).join(" "))} />}
      badge={<span className={cn("inline-flex h-5 shrink-0 items-center rounded-full border px-1.5 text-2xs font-medium", st.className)}>{st.label}</span>}>
      <span className="mr-1 text-muted-foreground">#{r.number}</span>
      {r.title}
    </RefRow>
  );
}

function RefRow({ r, icon, badge, children, canEdit, onUnlink }: { r: GitRef; icon: React.ReactNode; badge?: React.ReactNode; children: React.ReactNode; canEdit: boolean; onUnlink: () => void }) {
  const body = <span className="min-w-0 flex-1 truncate">{children}</span>;
  return (
    <li className="group flex items-center gap-2.5 px-3 py-2 text-ui">
      <span className="flex shrink-0">{icon}</span>
      {r.url ? (
        <a href={r.url} target="_blank" rel="noopener noreferrer nofollow" className="flex min-w-0 flex-1 items-center gap-1 hover:underline">
          {body}
          <ExternalLink className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100" />
        </a>
      ) : body}
      {badge}
      <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline" title={formatMoment(r.updated_at)}>
        {r.author ? `${r.author} · ` : ""}{relativeTime(r.updated_at)}
      </span>
      {canEdit ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon" variant="ghost" className="size-6 shrink-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label="Unlink" onClick={onUnlink}>
              <X className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Unlink from this ticket</TooltipContent>
        </Tooltip>
      ) : null}
    </li>
  );
}
