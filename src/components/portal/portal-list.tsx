"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronRight, Presentation } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { ProjectBadge } from "@/components/projects/pickers";
import { usePortalList } from "./hooks";

/** /portal: the client's portal projects. A client with exactly one goes straight to it. */
export function PortalList() {
  const q = usePortalList();
  const router = useRouter();
  const only = q.data?.projects.length === 1 ? q.data.projects[0]!.key : null;
  useEffect(() => {
    if (only) router.replace(`/portal/${only}`);
  }, [only, router]);

  if (q.isPending || only) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-20 w-full rounded-xl" />
        <Skeleton className="h-20 w-full rounded-xl" />
      </div>
    );
  }
  if (q.error) return <p className="text-sm text-destructive">{q.error.message}</p>;
  if (q.data.projects.length === 0) {
    return (
      <Empty className="border bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon"><Presentation /></EmptyMedia>
          <EmptyTitle>No shared projects yet</EmptyTitle>
          <EmptyDescription>When a team shares a project&apos;s progress with you, it appears here.</EmptyDescription>
        </EmptyHeader>
        {!q.data.portal_only ? <EmptyContent><Button asChild variant="outline"><Link href="/my-work">Open the full app</Link></Button></EmptyContent> : null}
      </Empty>
    );
  }
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">Your projects</h1>
        <p className="text-sm text-muted-foreground">Read-only progress shared with you.</p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {q.data.projects.map((p) => {
          const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
          return (
            <li key={p.key}>
              <Link href={`/portal/${p.key}`} className="group flex items-center gap-3 rounded-xl border bg-card p-4 shadow-xs transition-colors hover:border-primary/40">
                <ProjectBadge icon={p.icon} color={p.color} label={p.key} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{p.name}</p>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>
                    <span className="text-xs text-muted-foreground tabular-nums">{pct}%</span>
                  </div>
                </div>
                <ChevronRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
