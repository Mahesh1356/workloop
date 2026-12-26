"use client";

import { pendingClass, pendingProps } from "@/components/common/pending";
import { cn } from "@/lib/utils";
import { useMemo } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Gauge, HeartHandshake } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ProjectIcon } from "@/components/common/item-meta";
import { PageHeader, PageIcon } from "@/components/common/page";
import { UserAvatar } from "@/components/common/user-avatar";
import { StorageMeter } from "@/components/media/storage-meter";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { useMe, useProjects } from "@/lib/client/hooks";
import { can } from "@/components/settings/roles-hooks";
import { addDays, formatPlainDate, todayUtc } from "@/lib/shared/dates";
import { useDashPeople, useHealth, useMyDashboard, useOverdue, useThroughput, useWorkload } from "./hooks";
import { HEALTH_RULE, HealthGrid, Kpi, KpiRow, OverdueList, ThroughputChart, Widget, WidgetError, WorkloadTable } from "./widgets";

const RANGES = [
  { value: "4w", label: "4 weeks", days: 28 },
  { value: "12w", label: "12 weeks", days: 84 },
  { value: "6m", label: "6 months", days: 182 },
  { value: "1y", label: "1 year", days: 364 },
] as const;
type RangeValue = (typeof RANGES)[number]["value"];

function useDashParams() {
  const sp = useSearchParams();
  const pathname = usePathname();
  const range = (RANGES.find((r) => r.value === sp.get("range"))?.value ?? "12w") as RangeValue;
  const project = sp.get("project") ?? undefined;
  const person = sp.get("person") ?? undefined;
  const filters = useMemo(() => {
    const to = todayUtc();
    const days = RANGES.find((r) => r.value === range)!.days;
    return { project, person, from: addDays(to, -(days - 1)), to };
  }, [range, project, person]);
  const set = (k: "range" | "project" | "person", v: string | undefined) => {
    const next = new URLSearchParams(sp.toString());
    if (!v || (k === "range" && v === "12w")) next.delete(k);
    else next.set(k, v);
    const s = next.toString();
    window.history.replaceState(null, "", `${pathname}${s ? `?${s}` : ""}`);
  };
  return { range, filters, set };
}

export function DashboardView() {
  const { data: me } = useMe();
  useCrumbs([{ label: "Dashboard" }]);
  if (!me) return null;
  // The team view is for people whose role lets them see others' numbers (WL-17).
  // The server checks this again on every request.
  const seesOthers = can(me, "dashboard.view") && PEOPLE_PERMS.some((p) => can(me, p));
  return seesOthers ? <TeamDashboard /> : <PersonalDashboard />;
}

function Header({ title, description, children }: { title: string; description: string; children?: React.ReactNode }) {
  return (
    <PageHeader
      stackUntil="lg"
      icon={<PageIcon icon={Gauge} />}
      title={title}
      description={description}
      actions={children}
    />
  );
}

function RangeToggle({ value, onChange }: { value: RangeValue; onChange: (v: RangeValue) => void }) {
  return (
    <ToggleGroup type="single" variant="outline" size="sm" value={value} onValueChange={(v) => v && onChange(v as RangeValue)} aria-label="Date range">
      {RANGES.map((r) => (
        <ToggleGroupItem key={r.value} value={r.value} className="px-2.5 text-xs" aria-label={r.label}>{r.value}</ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

const PEOPLE_PERMS = ["analytics.people_all", "analytics.people_teams", "analytics.people_projects"];

function TeamDashboard() {
  const { range, filters, set } = useDashParams();
  const { data: projects } = useProjects();
  const { data: visible } = useDashPeople();
  const health = useHealth(filters.project);
  const throughput = useThroughput(filters);
  const workload = useWorkload(filters);
  const overdue = useOverdue(filters);
  const period = `${formatPlainDate(filters.from)} – ${formatPlainDate(filters.to)}`;
  const activeProjects = (projects ?? []).filter((p) => !p.archived_at);
  const members = visible?.people ?? [];
  const everyoneLabel = visible?.scope === "some" ? "Everyone I lead" : "Everyone";

  return (
    <>
      <Header title="Dashboard" description={`How projects are moving and where work is piling up · ${period}`}>
        <Select value={filters.project ?? "all"} onValueChange={(v) => set("project", v === "all" ? undefined : v)}>
          <SelectTrigger size="sm" className="w-[calc(50%-4px)] sm:w-44" aria-label="Project"><SelectValue placeholder="All projects" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All projects</SelectItem>
            <SelectSeparator />
            {activeProjects.map((p) => (
              <SelectItem key={p.id} value={p.id}><ProjectIcon project={p} className="size-4" /> {p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={filters.person ?? "all"} onValueChange={(v) => set("person", v === "all" ? undefined : v)}>
          <SelectTrigger size="sm" className="w-[calc(50%-4px)] sm:w-44" aria-label="Person"><SelectValue placeholder={everyoneLabel} /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{everyoneLabel}</SelectItem>
            <SelectSeparator />
            {members.map((p) => (
              <SelectItem key={p.user_id} value={p.user_id}><UserAvatar user={p} size="xs" /> {p.display_name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <RangeToggle value={range} onChange={(v) => set("range", v)} />
      </Header>
      <div className="mx-auto w-full max-w-7xl space-y-5 px-4 py-5 md:px-6 md:py-6">

      {throughput.error ? (
        <WidgetError error={throughput.error} />
      ) : (
        <div {...pendingProps(throughput.isPlaceholderData)} className={pendingClass(throughput.isPlaceholderData)}>
          <KpiRow t={throughput.data} loading={throughput.isPending || throughput.isPlaceholderData} />
        </div>
      )}

      <Widget
        title="Project health"
        description={filters.person ? "Health covers the whole project, not one person." : "Milestone projections, or overdue share where there's no target date."}
        info={HEALTH_RULE}
        refreshing={health.isPlaceholderData}
      >
        {health.error ? <WidgetError error={health.error} /> : <HealthGrid rows={health.data} loading={health.isPending || health.isPlaceholderData} />}
      </Widget>

      <div className="grid gap-5 xl:grid-cols-5">
        <Widget title="Throughput" description="Tickets finished and created per week" className="xl:col-span-3" refreshing={throughput.isPlaceholderData}>
          {throughput.error ? <WidgetError error={throughput.error} /> : <ThroughputChart t={throughput.data} loading={throughput.isPending || throughput.isPlaceholderData} />}
        </Widget>
        <Widget title="Overdue" description={overdue.data ? `${overdue.data.total} open past their due date` : "Open past their due date"} className="xl:col-span-2" refreshing={overdue.isPlaceholderData}>
          {overdue.error ? <WidgetError error={overdue.error} /> : <OverdueList data={overdue.data} loading={overdue.isPending || overdue.isPlaceholderData} />}
        </Widget>
      </div>

      <Widget
        title="Workload"
        description={
          <span className="inline-flex items-center gap-1.5">
            <HeartHandshake className="size-3.5" /> Use this to balance work, not to score people. Sorted by name.
            {visible?.scope === "some" ? " Shows you and the people in teams and projects you lead." : null}
          </span>
        }
        refreshing={workload.isPlaceholderData}
      >
        {workload.error ? <WidgetError error={workload.error} /> : <WorkloadTable rows={workload.data?.people} loading={workload.isPending || workload.isPlaceholderData} />}
      </Widget>

      <StorageMeter compact />
      </div>
    </>
  );
}

function PersonalDashboard() {
  const { range, filters, set } = useDashParams();
  const mine = useMyDashboard(filters);
  const health = useHealth(undefined);
  const w = mine.data?.workload;
  const t = mine.data?.throughput;
  const loading = mine.isPending || mine.isPlaceholderData;
  return (
    <>
      <Header title="Your dashboard" description={`Your own work and the health of your projects · ${formatPlainDate(filters.from)} – ${formatPlainDate(filters.to)}`}>
        <RangeToggle value={range} onChange={(v) => set("range", v)} />
      </Header>
      <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-5 md:px-6 md:py-6">
      {mine.error ? <WidgetError error={mine.error} /> : (
        <div {...pendingProps(mine.isPlaceholderData)} className={cn("grid grid-cols-2 gap-3 md:grid-cols-4", pendingClass(mine.isPlaceholderData))}>
          <Kpi label="Open" value={w?.open ?? 0} loading={loading} sub={<span>{w?.open_points ?? 0} points</span>} />
          <Kpi label="In progress / review" value={`${w?.in_progress ?? 0} / ${w?.in_review ?? 0}`} loading={loading} sub={w?.avg_days_in_review != null ? <span>{w.avg_days_in_review}d avg in review</span> : null} />
          <Kpi label="Overdue" value={w?.overdue ?? 0} loading={loading} />
          <Kpi label="Done in period" value={t?.totals.done ?? 0} loading={loading} delta={t ? { now: t.totals.done, prev: t.totals.done_prev } : undefined} />
        </div>
      )}
      <div className="grid gap-5 xl:grid-cols-5">
        <Widget title="Your throughput" description="Your tickets finished, and new tickets assigned to you, per week" className="xl:col-span-3" refreshing={mine.isPlaceholderData}>
          <ThroughputChart t={t} loading={loading} />
        </Widget>
        <Widget title="Your overdue tickets" className="xl:col-span-2" refreshing={mine.isPlaceholderData}>
          <OverdueList data={mine.data?.overdue} loading={loading} showAssignee={false} />
        </Widget>
      </div>
      <Widget title="Your projects" description="Health of the projects you can see" info={HEALTH_RULE}>
        {health.error ? <WidgetError error={health.error} /> : <HealthGrid rows={health.data} loading={health.isPending || health.isPlaceholderData} />}
      </Widget>
      </div>
    </>
  );
}
