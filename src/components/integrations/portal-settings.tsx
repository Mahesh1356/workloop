"use client";

import Link from "@/components/app/link";
import { ExternalLink, Presentation } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PendingDot } from "@/components/common/pending";
import { Skeleton } from "@/components/ui/skeleton";
import { usePortalSettings, useSetPortal } from "./hooks";

const SHOWN = ["Project name and icon", "Milestones with progress and target dates", "Recently shipped tickets (title and type)", "What's coming next", "Overall progress"];
const HIDDEN = ["Comments and descriptions", "People, emails and assignees", "Custom fields, labels and estimates", "Other projects and docs"];

/** Client portal toggle with what clients will and won't see (project admins). */
export function PortalSettings({ projectKey, canManage }: { projectKey: string; canManage: boolean }) {
  const q = usePortalSettings(projectKey, canManage);
  const set = useSetPortal(projectKey);
  const enabled = q.data?.enabled ?? false;
  return (
    <section className="rounded-xl border bg-card">
      <header className="flex items-start gap-3 border-b p-4 md:p-5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg tint [--tint:var(--tone-violet)]">
          <Presentation className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-semibold">Client portal</h2>
          <p className="text-sm text-muted-foreground">
            A read-only progress page for clients. Invite them as guests and add them to this project as viewers; when they sign in they land on the portal.
          </p>
        </div>
        {canManage ? (
          q.isPending ? <Skeleton className="h-5 w-9 rounded-full" /> : (
            <span className="flex items-center gap-2">
              <PendingDot show={set.isPending} />
              <Switch aria-label="Client portal" aria-busy={set.isPending || undefined} checked={enabled} disabled={set.isPending} onCheckedChange={(v) => set.mutate(v)} />
            </span>
          )
        ) : null}
      </header>
      <div className="grid gap-4 p-4 text-ui sm:grid-cols-2 md:p-5">
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Clients see</p>
          <ul className="space-y-1">{SHOWN.map((s) => <li key={s} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-(--tone-green)" />{s}</li>)}</ul>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium text-muted-foreground">Never shown</p>
          <ul className="space-y-1 text-muted-foreground">{HIDDEN.map((s) => <li key={s} className="flex gap-2"><span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/40" />{s}</li>)}</ul>
        </div>
      </div>
      {canManage && enabled ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 md:px-5">
          <p className="text-xs text-muted-foreground">Portal address: <code className="font-mono">/portal/{projectKey}</code></p>
          <Button asChild size="sm" variant="outline">
            <Link href={`/portal/${projectKey}`} target="_blank"><ExternalLink /> Preview portal</Link>
          </Button>
        </div>
      ) : null}
      {!canManage ? <p className="border-t px-4 py-3 text-xs text-muted-foreground md:px-5">Only project admins can turn the portal on or off.</p> : null}
    </section>
  );
}
