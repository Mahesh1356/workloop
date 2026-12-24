"use client";

import { useEffect, type ReactNode } from "react";
import Link from "@/components/app/link";
import { useParams, usePathname, useRouter } from "next/navigation";
import { Archive, FolderX, Lock, Trash2 } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { ProjectTabs, viewFromPath } from "@/components/projects/project-tabs";
import { ProjectBadge } from "@/components/projects/pickers";
import { useProject } from "@/components/projects/hooks";
import { RestoreButton } from "@/components/projects/restore-button";
import { Skeleton } from "@/components/ui/skeleton";
import { NavOutlet } from "@/components/app/shell/nav-pending";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ApiClientError } from "@/lib/client/api";

/**
 * Project frame: breadcrumb (Projects / Name / View) and a compact row of view tabs.
 * Reads the cached project query only; each view fetches its own data.
 */
export default function ProjectLayout({ children }: { children: ReactNode }) {
  const params = useParams<{ key: string }>();
  const rawKey = decodeURIComponent(params.key ?? "");
  const pathname = usePathname();
  const router = useRouter();
  const { data, error, isPending } = useProject(rawKey);
  const project = data?.project;
  const view = viewFromPath(pathname, rawKey);
  const itemNo = pathname.match(/\/items\/(\d+)/)?.[1];

  useCrumbs([
    { label: "Projects", href: "/projects" },
    { label: project?.name ?? rawKey.toUpperCase(), href: `/p/${project?.key ?? rawKey}` },
    ...(itemNo
      ? [{ label: `${project?.key ?? rawKey.toUpperCase()}-${itemNo}` }]
      : view && view.slug
        ? [{ label: view.label }]
        : [{ label: "Overview" }]),
  ]);

  // Old key (alias) or lowercase key: move to the canonical address.
  useEffect(() => {
    if (project && project.key !== rawKey) {
      const rest = pathname.split("/").slice(3).join("/");
      router.replace(`/p/${project.key}${rest ? `/${rest}` : ""}${window.location.search}`);
    }
  }, [project, rawKey, pathname, router]);

  if (error && !data) {
    const notFound = error instanceof ApiClientError && (error.status === 404 || error.status === 403);
    return (
      <Empty className="m-4 border md:m-6">
        <EmptyHeader>
          <EmptyMedia variant="icon"><FolderX /></EmptyMedia>
          <EmptyTitle>{notFound ? "Project not found" : "Couldn't load this project"}</EmptyTitle>
          <EmptyDescription>
            {notFound ? `There's no project with the key ${rawKey.toUpperCase()}, or you don't have access to it.` : error.message}
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline"><Link href="/projects">All projects</Link></Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-3 border-b px-3 md:px-6">
        <Link href={`/p/${project?.key ?? rawKey}`} className="hidden shrink-0 items-center gap-2 py-2 pr-2 sm:flex" title={project?.name}>
          {isPending ? (
            <Skeleton className="size-6 rounded-md" />
          ) : (
            <ProjectBadge icon={project?.icon} color={project?.color} label={project?.key} size="sm" />
          )}
          <span className="max-w-40 truncate text-sm font-semibold lg:max-w-60">{project?.name ?? <Skeleton className="h-4 w-24" />}</span>
          {project?.visibility === "private" ? <Lock className="size-3.5 text-muted-foreground" aria-label="Private" /> : null}
        </Link>
        <span className="hidden h-5 w-px shrink-0 bg-border sm:block" />
        <ProjectTabs projectKey={project?.key ?? rawKey.toUpperCase()} method={project?.method ?? "scrum"} />
      </div>
      {project?.deleted_at || project?.archived_at ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-amber-500/10 px-4 py-2 text-sm text-amber-800 md:px-6 dark:text-amber-300">
          {project.deleted_at ? <Trash2 className="size-4" /> : <Archive className="size-4" />}
          <span className="flex-1">
            {project.deleted_at
              ? "This project is in the trash. It will be deleted for good 30 days after it was trashed."
              : "This project is archived. It's hidden from the sidebar and project lists."}
          </span>
          {data?.my_role === "admin" ? <RestoreButton projectKey={project.key} trashed={!!project.deleted_at} /> : null}
        </div>
      ) : null}
      <div className="flex min-h-0 flex-1 flex-col">
        <NavOutlet scope="project">{children}</NavOutlet>
      </div>
    </div>
  );
}
