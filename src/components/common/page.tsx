"use client";

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Page layout primitives. Every screen uses one of two headers so titles, spacing and
 * actions line up across the app:
 * - `PageHeader`  top-level pages (My work, Inbox, Projects, Docs, Dashboard …)
 * - `ViewHeader`  compact one-line header for views inside a project (Board, Backlog …)
 */

/** Neutral icon tile shown next to a page title. */
export function PageIcon({ icon: I, className }: { icon: LucideIcon; className?: string }) {
  return (
    <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-lg border bg-muted/50 text-muted-foreground md:size-9", className)}>
      <I className="size-4" aria-hidden />
    </span>
  );
}

/** Standard page header used across screens: title, optional description, actions on the right. */
export function PageHeader({
  title,
  description,
  actions,
  className,
  children,
  stackUntil = "sm",
  contained,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
  /** Kept for callers; headers show a big title with no icon tile (Kivo style). */
  icon?: ReactNode;
  /** Optional second row (tabs, filters, toolbars). */
  children?: ReactNode;
  /** Width below which actions drop under the title (use "lg" when there are many actions). */
  stackUntil?: "sm" | "lg";
  /** Line the header up with a `page-width` body (dashboards, planning pages). */
  contained?: boolean;
}) {
  return (
    <div className={cn("flex shrink-0 flex-col gap-4 px-4 pt-5 pb-3 md:px-6 md:pt-7 md:pb-4", contained && "px-0 md:px-0 [&>*]:page-width [&>*]:px-4 md:[&>*]:px-6", className)}>
      <div className={cn("flex flex-col gap-3", stackUntil === "lg" ? "lg:flex-row lg:items-end lg:justify-between" : "sm:flex-row sm:items-end sm:justify-between")}>
        <div className="flex min-w-0 items-center gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-xl leading-tight font-semibold tracking-[-0.02em] md:text-[26px]">{title}</h1>
            {description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{description}</p> : null}
          </div>
        </div>
        {actions ? <div className={cn("flex flex-wrap items-center gap-2", stackUntil === "lg" ? "lg:shrink-0 lg:justify-end" : "sm:shrink-0 sm:justify-end")}>{actions}</div> : null}
      </div>
      {children}
    </div>
  );
}

/**
 * Compact header for a view inside a project: icon, title, inline meta (counts, sprint
 * picker …) and actions on the right. On phones the meta drops to its own line under the
 * title so actions never wrap awkwardly.
 */
export function ViewHeader({
  title,
  meta,
  actions,
  children,
  className,
  contained,
}: {
  /** Kept for callers; not shown. */
  icon?: LucideIcon;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Line the header up with a `page-width` body. */
  contained?: boolean;
}) {
  return (
    <div className={cn("flex shrink-0 flex-col gap-3 px-4 pt-4 pb-3 md:px-6 md:pt-5", contained && "px-0 md:px-0 [&>*]:page-width [&>*]:px-4 md:[&>*]:px-6", className)}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="flex h-8 shrink-0 items-center gap-2 text-lg font-semibold tracking-[-0.02em] md:text-xl">
          {title}
        </h1>
        {actions ? <div className="order-2 ml-auto flex items-center gap-2 sm:order-3">{actions}</div> : null}
        {meta ? (
          <div className="order-3 flex min-w-0 basis-full flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground tabular-nums sm:order-2 sm:basis-auto">
            {meta}
          </div>
        ) : null}
      </div>
      {children}
    </div>
  );
}

export function PageBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex-1 px-4 py-4 md:px-6 md:py-6", className)}>{children}</div>;
}

/** Small uppercase section label used above groups of cards or rows. */
export function SectionLabel({ children, className, actions }: { children: ReactNode; className?: string; actions?: ReactNode }) {
  return (
    <div className={cn("mb-2.5 flex items-center justify-between gap-2", className)}>
      <h2 className="flex items-center gap-2 text-sm font-medium text-foreground [&>span]:font-normal [&>span]:text-muted-foreground">{children}</h2>
      {actions}
    </div>
  );
}
