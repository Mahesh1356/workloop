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
  work_item_events: "Ticket events",
  doc_versions: "Doc versions",
  docs: "Docs",
  comments: "Comments",
  attachments: "File records",
  notifications: "Notifications",
  profiles: "People",
};

function tone(pct: number, base: string) {
  if (pct >= 90) return { bar: "var(--destructive)", text: "text-destructive", pill: "bg-destructive/10 text-destructive" };
  if (pct >= 70) return { bar: "var(--tone-yellow)", text: "text-warning", pill: "bg-warning/10 text-warning" };
  return { bar: base, text: "text-muted-foreground", pill: "bg-muted text-muted-foreground" };
}

/** One limit as a tile: the amount big, the limit small, a bar and the share used. */
function Meter({ icon, label, used, limit, detail, color }: { icon: React.ReactNode; label: string; used: number; limit: number; detail?: string; color: string }) {
  const pct = limit ? Math.min(100, (used / limit) * 100) : 0;
  const t = tone(pct, color);
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-xl border bg-background p-4">
      <div className="flex items-center gap-2 text-ui">
        <span className="tint flex size-7 items-center justify-center rounded-lg [&_svg]:size-3.5" style={{ "--tint": t.bar } as React.CSSProperties}>{icon}</span>
        <span className="font-medium">{label}</span>
        <span className={cn("ml-auto rounded-md px-1.5 py-0.5 text-2xs font-medium tabular-nums", t.pill)}>{pct < 1 && used > 0 ? "<1" : Math.round(pct)}% used</span>
      </div>
      <p className="tabular-nums">
        <span className="text-2xl font-semibold tracking-tight">{prettyBytes(used)}</span>
        <span className="ml-1 text-sm text-muted-foreground">of {prettyBytes(limit)}</span>
      </p>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
        <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${Math.max(pct, used > 0 ? 1 : 0)}%`, background: t.bar }} />
      </div>
      {detail ? <p className="text-xs text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-lg bg-muted/50 px-3 py-2.5">
      <p className="truncate text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-semibold tabular-nums">{value}</p>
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
    <div className={cn("rounded-xl border bg-card p-4 md:p-5", className)}>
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
    <div className="@container space-y-4">
      {/* Side by side when there's room: by screen on the Media library, by card width on a dashboard. */}
      <div className={cn("grid gap-3", compact ? "@lg:grid-cols-2" : "sm:grid-cols-2")}>
        <Meter icon={<Database />} label="Database" color="var(--brand)" used={s.database_bytes} limit={s.limits.database_bytes} detail="Tickets, docs, history and settings" />
        <Meter
          icon={<HardDrive />}
          label="File storage"
          color="var(--tone-blue)"
          used={s.storage_bytes}
          limit={s.limits.storage_bytes}
          detail={`${s.storage_objects.toLocaleString()} stored ${s.storage_objects === 1 ? "object" : "objects"}`}
        />
      </div>
      {!compact ? (
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <section className="rounded-xl border p-4">
            <h4 className="mb-3 text-ui font-medium">Files</h4>
            <div className="grid grid-cols-2 gap-2">
              <Stat label="Images" value={`${a.images.toLocaleString()} · ${prettyBytes(a.image_bytes)}`} />
              <Stat label="Other files" value={`${(a.ready - a.images).toLocaleString()} · ${prettyBytes(a.file_bytes)}`} />
              <Stat label="Average image" value={a.images ? prettyBytes(a.avg_image_bytes) : "—"} />
              <Stat label="Removed (notes kept)" value={a.removed.toLocaleString()} />
            </div>
          </section>
          <section className="rounded-xl border p-4">
            <h4 className="mb-3 text-ui font-medium">Largest tables</h4>
            <ul className="space-y-2.5">
              {top.map((t) => (
                <li key={t.name} className="text-ui">
                  <div className="flex items-center gap-2">
                    <span className="truncate" title={t.name}>{TABLE_LABELS[t.name] ?? t.name.replaceAll("_", " ")}</span>
                    <span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{prettyBytes(t.bytes)}</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-(--brand)/60" style={{ width: `${(t.bytes / maxTable) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      ) : null}
      <div className="flex gap-2.5 rounded-lg bg-muted/50 px-3 py-2.5 text-xs leading-relaxed text-muted-foreground">
        <Lightbulb className="mt-px size-3.5 shrink-0 text-(--tone-yellow)" />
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
