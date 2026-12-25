"use client";

import { useParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject, useProjectSummary } from "@/components/projects/hooks";
import {
  ActiveSprintCard, EmptyProject, MilestonesCard, OverviewHeader, StatCards, StatCardsSkeleton, StatusChart, WorkloadCard,
} from "@/components/projects/overview";
import { ActivityFeed } from "@/components/projects/activity-feed";

/** Project overview: header, stats, active sprint, status chart, milestones, workload and activity. */
export default function ProjectOverviewPage() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key ?? "");
  const { data: detail } = useProject(key);
  const { data: sum, isPending } = useProjectSummary(detail?.project.key ?? key);

  if (!detail) {
    return (
      <div className="space-y-6 px-4 py-6 md:px-6">
        <div className="flex items-center gap-4">
          <Skeleton className="size-12 rounded-xl" />
          <div className="space-y-2"><Skeleton className="h-5 w-48" /><Skeleton className="h-4 w-72" /></div>
        </div>
        <StatCardsSkeleton />
      </div>
    );
  }

  const p = detail.project;
  const estimates = p.estimate_type === "points";
  const empty = sum && sum.summary.total === 0;

  return (
    <div className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-6 md:px-6">
      <OverviewHeader detail={detail} />
      {isPending || !sum ? (
        <StatCardsSkeleton />
      ) : empty ? (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2"><EmptyProject detail={detail} /></div>
          <ActivityFeed detail={detail} />
        </div>
      ) : (
        <>
          <StatCards s={sum.summary} showPoints={estimates} />
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="min-w-0 space-y-4 lg:col-span-2">
              <div className="grid gap-4 md:grid-cols-2">
                {p.method === "scrum" ? <ActiveSprintCard sprint={sum.active_sprint} projectKey={p.key} estimates={estimates} /> : null}
                <div className={p.method === "scrum" ? undefined : "md:col-span-2"}>
                  <StatusChart data={sum.by_status} />
                </div>
              </div>
              <MilestonesCard milestones={sum.milestones} projectKey={p.key} />
            </div>
            <div className="min-w-0 space-y-4">
              <WorkloadCard workload={sum.workload} estimates={estimates} />
              <ActivityFeed detail={detail} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
