"use client";

import { useRouter } from "next/navigation";
import { Check, ChevronDown, FolderKanban, Lock, Star } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { useProjects } from "@/lib/client/hooks";
import { orderByShortcuts, useShortcuts } from "@/components/app/shell/shortcuts";
import { ProjectBadge } from "./pickers";

type Current = { key: string; name: string; icon: string | null; color: string | null; visibility: "private" | "workspace" } | undefined;

/**
 * The project name at the start of the tab bar, as a menu to switch project. Starred and
 * recently opened projects come first; the same view opens in the other project.
 */
export function ProjectSwitcher({ project, loading, viewSlug }: { project: Current; loading: boolean; viewSlug: string }) {
  const router = useRouter();
  const { data: projects } = useProjects();
  const { data: shortcuts } = useShortcuts();
  const { list, starred } = orderByShortcuts((projects ?? []).filter((p) => !p.archived_at), "project", (p) => p.id, shortcuts);
  const go = (key: string) => router.push(viewSlug ? `/p/${key}/${viewSlug}` : `/p/${key}`);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="hidden shrink-0 items-center gap-2 rounded-md py-1.5 pr-1.5 pl-1 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-accent sm:flex"
        aria-label="Switch project"
        title={project ? `${project.name}: switch project` : undefined}
      >
        {loading ? <Skeleton className="size-6 rounded-md" /> : <ProjectBadge icon={project?.icon} color={project?.color} label={project?.key} size="sm" />}
        <span className="max-w-40 truncate text-sm font-semibold lg:max-w-60">{project?.name ?? <Skeleton className="h-4 w-24" />}</span>
        {project?.visibility === "private" ? <Lock className="size-3.5 text-muted-foreground" aria-label="Private" /> : null}
        <ChevronDown className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70vh] w-64 overflow-y-auto">
        <DropdownMenuLabel className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Switch project</DropdownMenuLabel>
        {list.map((p) => (
          <DropdownMenuItem key={p.id} onSelect={() => p.key !== project?.key && go(p.key)} className="gap-2">
            <ProjectBadge icon={p.icon} color={p.color} label={p.key} size="sm" />
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            {starred.has(p.id) ? <Star className="size-3.5 fill-current text-star" aria-label="Starred" /> : null}
            {p.key === project?.key ? <Check className="size-3.5" aria-label="Current project" /> : null}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => router.push("/projects")} className="gap-2 text-muted-foreground">
          <FolderKanban className="size-4" /> All projects
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
