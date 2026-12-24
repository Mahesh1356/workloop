"use client";

import Link from "@/components/app/link";
import { Database, HardDrive, Images, Lightbulb, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { prettyBytes } from "@/lib/shared/file-rules";
import { cn } from "@/lib/utils";
import { useStorageStats } from "./hooks";
import type { StorageStats } from "./types";

export { StorageHint, STORAGE_HINTS, type StorageHintKind } from "./storage-hint";

const TABLE_LABELS: Record<string, string> = {
  activity_log: "Activity history",
  work_items: "Tickets",
  doc_versions: "Doc versions",
  docs: "Docs",
  comments: "Comments",
  attachments: "File records",
  notifications: "Notifications",
  profiles: "People",
};

function tone(pct: number) {
  if (pct >= 90) return { bar: "bg-destructive", text: "text-destructive" };
  if (pct >= 70) return { bar: "bg-amber-500", text: "text-amber-600 dark:text-amber-400" };
  return { bar: "bg-primary", text: "text-muted-foreground" };
}

function Meter({ icon, label, used, limit, detail }: { icon: React.ReactNode; label: string; used: number; limit: number; detail?: string }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  const t = tone(pct);
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 text-[13px]">
        <span className="flex size-6 items-center justify-center rounded-md bg-muted text-muted-foreground [&_svg]:size-3.5">{icon}</span>
        <span className="font-medium">{label}</span>
        <span className="ml-auto tabular-nums">
          <span className="font-medium">{prettyBytes(used)}</span>
          <span className="text-muted-foreground"> of {prettyBytes(limit)}</span>
        </span>
      </div>
      <div
        className="h-2 overflow-hidden rounded-full bg-muted"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={used}
      >
        <div className={cn("h-full rounded-full transition-[width] duration-500", t.bar)} style={{ width: `${Math.max(pct, used > 0 ? 1 : 0)}%` }} />
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{detail}</span>
        <span className={cn("tabular-nums", t.text)}>{pct < 1 && used > 0 ? "<1" : Math.round(pct)}% used</span>
      </div>
    </div>
  );
}

/**
 * Storage usage against the Supabase Free plan (500 MB database, 1 GB files).
 * Admins only (the API refuses others). `compact` fits a dashboard card.
 */
export function StorageMeter({ compact = false, className }: { compact?: boolean; className?: string }) {
  const q = useStorageStats();
  const s = q.data;
  return (
    <div className={cn("rounded-xl border bg-card p-4", className)}>
      <div className="mb-4 flex items-center gap-2">
        <div>
          <h3 className="text-sm font-semibold">Storage</h3>
          <p className="text-xs text-muted-foreground">Compared with the Supabase Free plan limits</p>
        </div>
        <Button
          variant="ghost"
          size="icon-xs"
          className="ml-auto text-muted-foreground"
          aria-label="Refresh storage numbers"
          onClick={() => q.refetch()}
          disabled={q.isFetching}
        >
          <RefreshCw className={cn(q.isFetching && "animate-spin")} />
        </Button>
      </div>
      {q.isLoading ? (
        <div className="space-y-5">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
      ) : q.error || !s ? (
        <p className="text-sm text-muted-foreground">{(q.error as Error)?.message ?? "Couldn't load storage numbers."}</p>
      ) : (
        <StorageBody s={s} compact={compact} />
      )}
    </div>
  );
}

function StorageBody({ s, compact }: { s: StorageStats; compact: boolean }) {
  const a = s.attachments;
  const top = s.tables.slice(0, compact ? 0 : 6);
  const maxTable = Math.max(1, ...top.map((t) => t.bytes));
  return (
    <div className="space-y-5">
      <Meter icon={<Database />} label="Database" used={s.database_bytes} limit={s.limits.database_bytes} detail="Tickets, docs, history and settings" />
      <Meter
        icon={<HardDrive />}
        label="File storage"
        used={s.storage_bytes}
        limit={s.limits.storage_bytes}
        detail={`${s.storage_objects.toLocaleString()} stored ${s.storage_objects === 1 ? "object" : "objects"}`}
      />
      {!compact ? (
        <div className="grid items-start gap-4 sm:grid-cols-2">
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Files</p>
            <dl className="grid grid-cols-2 gap-y-1.5 text-[13px]">
              <dt className="text-muted-foreground">Images</dt>
              <dd className="text-right tabular-nums">{a.images.toLocaleString()} · {prettyBytes(a.image_bytes)}</dd>
              <dt className="text-muted-foreground">Other files</dt>
              <dd className="text-right tabular-nums">{(a.ready - a.images).toLocaleString()} · {prettyBytes(a.file_bytes)}</dd>
              <dt className="text-muted-foreground">Average image</dt>
              <dd className="text-right tabular-nums">{a.images ? prettyBytes(a.avg_image_bytes) : "—"}</dd>
              <dt className="text-muted-foreground">Removed (notes kept)</dt>
              <dd className="text-right tabular-nums">{a.removed.toLocaleString()}</dd>
            </dl>
          </div>
          <div className="rounded-lg border bg-muted/20 p-3">
            <p className="mb-2 text-xs font-medium text-muted-foreground">Largest tables</p>
            <ul className="space-y-1.5">
              {top.map((t) => (
                <li key={t.name} className="text-[13px]">
                  <div className="flex items-center gap-2">
                    <span className="truncate" title={t.name}>{TABLE_LABELS[t.name] ?? t.name.replaceAll("_", " ")}</span>
                    <span className="ml-auto shrink-0 tabular-nums text-muted-foreground">{prettyBytes(t.bytes)}</span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-foreground/25" style={{ width: `${(t.bytes / maxTable) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
      <div className="flex gap-2 rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground">
        <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-amber-500" />
        <p>
          Images and docs use the most space; delete old media in the{" "}
          <Link href="/settings/media" className="inline-flex items-center gap-0.5 font-medium text-foreground underline-offset-2 hover:underline">
            <Images className="size-3" /> Media library
          </Link>
          . Turning off activity history in Settings also saves database space.
        </p>
      </div>
    </div>
  );
}
