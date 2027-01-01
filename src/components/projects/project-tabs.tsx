"use client";

import { useRef } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, horizontalListSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import Link from "@/components/app/link";
import { useNavPath } from "@/components/app/shell/nav-pending";
import { Flag, GanttChart, Kanban, LayoutDashboard, ListTodo, Plug, Rows3, Settings, UsersRound, Workflow, Zap, type LucideIcon } from "lucide-react";
import { orderSlugs } from "@/lib/shared/tab-order";
import { cn } from "@/lib/utils";
import { useActiveTabInView } from "@/lib/client/use-active-tab-in-view";
import { useSaveUiLayout, useUiLayout } from "./layout-hooks";

export type ProjectView = { slug: string; label: string; icon: LucideIcon; scrumOnly?: boolean };

export const PROJECT_TABS: ProjectView[] = [
  { slug: "", label: "Overview", icon: LayoutDashboard },
  { slug: "board", label: "Board", icon: Kanban },
  { slug: "list", label: "List", icon: Rows3 },
  { slug: "timeline", label: "Timeline", icon: GanttChart },
  { slug: "workload", label: "Workload", icon: UsersRound },
  { slug: "backlog", label: "Backlog", icon: ListTodo },
  { slug: "sprints", label: "Sprints", icon: Zap, scrumOnly: true },
  { slug: "milestones", label: "Milestones", icon: Flag },
  { slug: "automations", label: "Automations", icon: Workflow },
  { slug: "integrations", label: "Integrations", icon: Plug },
  { slug: "settings", label: "Settings", icon: Settings },
];

export function viewFromPath(pathname: string, key: string): ProjectView | undefined {
  const rest = pathname.split("/").slice(3); // ["", "p", KEY, ...]
  const slug = rest[0] ?? "";
  void key;
  return PROJECT_TABS.find((t) => t.slug === slug);
}

// dnd-kit ids can't be empty; Overview's slug is "".
const idOf = (slug: string) => slug || "overview";
const slugOf = (id: string) => (id === "overview" ? "" : id);

/**
 * Compact, horizontally scrollable row of project views (Plane-style underline tabs). Drag a
 * tab to move it (or focus it, press Space, move with the arrow keys, Space again); the order
 * is saved for you and used on every project.
 */
export function ProjectTabs({ projectKey, method }: { projectKey: string; method: "scrum" | "kanban" }) {
  const pathname = useNavPath();
  const tabRow = useActiveTabInView<HTMLElement>(pathname);
  const base = `/p/${projectKey}`;
  const current = viewFromPath(pathname, projectKey);
  const layout = useUiLayout();
  const save = useSaveUiLayout();
  const order = orderSlugs(PROJECT_TABS.map((t) => t.slug), layout.data?.project_tabs);
  const tabs = order
    .map((s) => PROJECT_TABS.find((t) => t.slug === s)!)
    .filter((t) => !(t.scrumOnly && method === "kanban"));
  // A drag ends with a click on the tab under the pointer; don't follow that one.
  const justDragged = useRef(false);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] } }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    justDragged.current = true;
    setTimeout(() => { justDragged.current = false; }, 50);
    if (!over || active.id === over.id) return;
    const from = order.indexOf(slugOf(String(active.id)));
    const to = order.indexOf(slugOf(String(over.id)));
    if (from < 0 || to < 0) return;
    save.mutate({ project_tabs: arrayMove(order, from, to) });
  };

  return (
    <nav ref={tabRow} aria-label="Project views" className="-mb-px flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] [scrollbar-width:none] md:[mask-image:none] [&::-webkit-scrollbar]:hidden">
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={() => { justDragged.current = true; }} onDragEnd={onDragEnd} onDragCancel={() => { justDragged.current = false; }}>
        <SortableContext items={tabs.map((t) => idOf(t.slug))} strategy={horizontalListSortingStrategy}>
          {tabs.map((t) => (
            <SortableTab key={t.slug} tab={t} href={t.slug ? `${base}/${t.slug}` : base} active={current?.slug === t.slug} justDragged={justDragged} />
          ))}
        </SortableContext>
      </DndContext>
    </nav>
  );
}

function SortableTab({ tab: t, href, active, justDragged }: { tab: ProjectView; href: string; active: boolean; justDragged: React.RefObject<boolean> }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: idOf(t.slug) });
  return (
    <Link
      ref={setNodeRef}
      href={href}
      aria-current={active ? "page" : undefined}
      {...attributes}
      {...listeners}
      role={undefined}
      aria-roledescription="Tab you can move"
      aria-describedby={undefined}
      title={`${t.label}. Drag to move this tab.`}
      onClickCapture={(e) => {
        if (justDragged.current) { e.preventDefault(); e.stopPropagation(); }
      }}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "relative flex h-11 shrink-0 touch-pan-x items-center gap-1.5 rounded-none px-2.5 text-ui font-medium whitespace-nowrap text-muted-foreground transition-colors select-none hover:text-foreground",
        "after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-transparent",
        active && "text-foreground after:bg-primary",
        isDragging && "z-10 cursor-grabbing bg-background text-foreground opacity-90",
      )}
    >
      <t.icon className="size-4" />
      {t.label}
    </Link>
  );
}
