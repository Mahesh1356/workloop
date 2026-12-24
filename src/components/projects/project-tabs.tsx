"use client";

import Link from "@/components/app/link";
import { useNavPath } from "@/components/app/shell/nav-pending";
import { Flag, GanttChart, Kanban, LayoutDashboard, ListTodo, Plug, Rows3, Settings, UsersRound, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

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
  { slug: "integrations", label: "Integrations", icon: Plug },
  { slug: "settings", label: "Settings", icon: Settings },
];

export function viewFromPath(pathname: string, key: string): ProjectView | undefined {
  const rest = pathname.split("/").slice(3); // ["", "p", KEY, ...]
  const slug = rest[0] ?? "";
  void key;
  return PROJECT_TABS.find((t) => t.slug === slug);
}

/** Compact, horizontally scrollable row of project views (Plane-style underline tabs). */
export function ProjectTabs({ projectKey, method }: { projectKey: string; method: "scrum" | "kanban" }) {
  const pathname = useNavPath();
  const base = `/p/${projectKey}`;
  const current = viewFromPath(pathname, projectKey);
  return (
    <nav aria-label="Project views" className="-mb-px flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-28px),transparent)] [scrollbar-width:none] md:[mask-image:none] [&::-webkit-scrollbar]:hidden">
      {PROJECT_TABS.filter((t) => !(t.scrumOnly && method === "kanban")).map((t) => {
        const href = t.slug ? `${base}/${t.slug}` : base;
        const active = current?.slug === t.slug;
        return (
          <Link
            key={t.slug}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative flex h-11 shrink-0 items-center gap-1.5 rounded-none px-2.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground",
              "after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full after:bg-transparent",
              active && "text-foreground after:bg-primary",
            )}
          >
            <t.icon className="size-4" />
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
