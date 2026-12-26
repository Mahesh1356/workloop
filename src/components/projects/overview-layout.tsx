"use client";

import { Check, LayoutGrid, RotateCcw } from "lucide-react";
import { AddWidget, ExtraWidgets, WidgetGrid, type Board } from "@/components/dashboard/custom-dashboard";
import { can } from "@/components/settings/roles-hooks";
import { Button } from "@/components/ui/button";
import { useMe } from "@/lib/client/hooks";
import { OVERVIEW_KINDS, defaultOverview, isOverviewCard, type DashboardWidget } from "@/lib/shared/dashboard-widgets";
import { ActivityFeed } from "./activity-feed";
import type { ProjectDetail, ProjectSummaryPayload } from "./hooks";
import { useSaveUiLayout, useUiLayout } from "./layout-hooks";
import { ActiveSprintCard, MilestonesCard, StatCards, StatusChart, WorkloadCard } from "./overview";

/**
 * The project overview as widgets each person arranges (Customise): move, resize, remove,
 * and add charts that show only this project. The layout is the person's own and the same
 * on every project; a scrum-only card is hidden on kanban projects and kept for later.
 */
/** The Customise / Done button; the page puts it in the overview header. */
export function CustomiseButton({ editing, onChange }: { editing: boolean; onChange: (v: boolean) => void }) {
  return (
    <Button variant={editing ? "default" : "outline"} size="sm" onClick={() => onChange(!editing)} aria-pressed={editing}>
      {editing ? <><Check /> Done</> : <><LayoutGrid /> Customise</>}
    </Button>
  );
}

export function OverviewWidgets({ detail, sum, editing, onEditing }: { detail: ProjectDetail; sum: ProjectSummaryPayload; editing: boolean; onEditing: (v: boolean) => void }) {
  const p = detail.project;
  const estimates = p.estimate_type === "points";
  const { data: me } = useMe();
  const layout = useUiLayout();
  const save = useSaveUiLayout();
  const saved = layout.data?.project_overview ?? null;
  const all = saved ?? defaultOverview(p.method);
  const hidden = (w: DashboardWidget) => w.kind === "ov_sprint" && p.method !== "scrum";
  const shown = all.filter((w) => !hidden(w));
  const board: Board = { filter: { range: { preset: "90d" }, where: [{ field: "project", op: "is", values: [p.id] }] }, widgets: shown };
  // Keep cards hidden on this project (e.g. Active sprint on kanban) where they were.
  const setWidgets = (next: DashboardWidget[]) => save.mutate({ project_overview: [...next, ...all.filter(hidden)] });
  const dashboards = can(me, "dashboard.view");

  const render = (w: DashboardWidget) => {
    switch (w.kind) {
      case "ov_stats": return <StatCards s={sum.summary} showPoints={estimates} />;
      case "ov_sprint": return <ActiveSprintCard sprint={sum.active_sprint} projectKey={p.key} estimates={estimates} />;
      case "ov_status": return <StatusChart data={sum.by_status} />;
      case "ov_milestones": return <MilestonesCard milestones={sum.milestones} projectKey={p.key} />;
      case "ov_workload": return <WorkloadCard workload={sum.workload} estimates={estimates} />;
      case "ov_activity": return <ActivityFeed detail={detail} />;
      default: return null;
    }
  };

  return (
    <section aria-label="Overview widgets" className="space-y-4">
      {editing ? (
        <div className="flex flex-wrap items-center justify-end gap-2 rounded-xl border border-dashed px-3 py-2">
          <>
            <span className="mr-auto text-xs text-muted-foreground">Your layout, the same on every project. Drag the grip to move a widget.</span>
            {saved ? (
              <Button variant="ghost" size="sm" onClick={() => save.mutate({ project_overview: null })}><RotateCcw /> Reset</Button>
            ) : null}
            {layout.data?.project_tabs ? (
              <Button variant="ghost" size="sm" onClick={() => save.mutate({ project_tabs: null })}><RotateCcw /> Reset tab order</Button>
            ) : null}
            <AddWidget
              dash={board}
              kinds={OVERVIEW_KINDS}
              where="overview"
              allowed={(k) => isOverviewCard(k) ? !(k === "ov_sprint" && p.method !== "scrum") : dashboards}
              onAdd={(w) => setWidgets([...shown, w])}
            />
          </>
        </div>
      ) : null}
      <ExtraWidgets.Provider value={render}>
        <WidgetGrid dash={board} editing={editing} onWidgets={setWidgets} onEdit={() => onEditing(true)} canEdit emptyText="This overview is empty" />
      </ExtraWidgets.Provider>
    </section>
  );
}
