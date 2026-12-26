"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject, useProjectSummary } from "@/components/projects/hooks";
import { EmptyProject, OverviewHeader, StatCardsSkeleton } from "@/components/projects/overview";
import { ActivityFeed } from "@/components/projects/activity-feed";
import { CustomiseButton, OverviewWidgets } from "@/components/projects/overview-layout";

/**
 * Project overview: header, then widgets each person arranges (stats, active sprint, status
 * chart, milestones, workload, activity, and charts for this project).
 */
export default function ProjectOverviewPage() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key ?? "");
  const { data: detail } = useProject(key);
  const { data: sum, isPending } = useProjectSummary(detail?.project.key ?? key);
  const [editing, setEditing] = useState(false);

  if (!detail) {
    return (
      <div className="space-y-4 px-4 py-4 md:px-6 md:py-6">
        <div className="flex items-center gap-4">
          <Skeleton className="size-12 rounded-xl" />
          <div className="space-y-2"><Skeleton className="h-5 w-48" /><Skeleton className="h-4 w-72" /></div>
        </div>
        <StatCardsSkeleton />
      </div>
    );
  }

  const empty = sum && sum.summary.total === 0;

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-4 px-4 py-4 md:px-6 md:py-6">
      <OverviewHeader detail={detail} customise={sum && !empty ? <CustomiseButton editing={editing} onChange={setEditing} /> : null} />
      {isPending || !sum ? (
        <StatCardsSkeleton />
      ) : empty ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2"><EmptyProject detail={detail} /></div>
          <ActivityFeed detail={detail} />
        </div>
      ) : (
        <OverviewWidgets detail={detail} sum={sum} editing={editing} onEditing={setEditing} />
      )}
    </div>
  );
}
