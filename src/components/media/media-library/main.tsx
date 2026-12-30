"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowDownWideNarrow, FilterX, Images, Loader2, PencilLine, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { SettingsPage } from "@/components/settings/settings-nav";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { isAdmin, useMe, useProjects } from "@/lib/client/hooks";
import { MB, MEDIA_KINDS, prettyBytes } from "@/lib/shared/file-rules";
import { useMediaList, useSetNotes } from "../hooks";
import { LinkToDialog } from "../link-dialog";
import { NoteDialog, RemoveFilesDialog } from "../remove-dialog";
import { StorageMeter } from "../storage-meter";
import { type MediaFilters, type MediaItem } from "../types";
import { DetailSheet, FilterSelect, MediaRow } from "./rows";

export const ALL = "__all";
export const SIZES = [
  { value: ALL, label: "Any size" },
  { value: String(1 * MB), label: "Over 1 MB" },
  { value: String(5 * MB), label: "Over 5 MB" },
  { value: String(10 * MB), label: "Over 10 MB" },
  { value: String(25 * MB), label: "Over 25 MB" },
];
export const DATES = [
  { value: ALL, label: "Any time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "-90", label: "Older than 90 days" },
  { value: "-365", label: "Older than a year" },
];
export const SORTS = [
  { value: "created_at:desc", label: "Newest first" },
  { value: "created_at:asc", label: "Oldest first" },
  { value: "size:desc", label: "Largest first" },
  { value: "size:asc", label: "Smallest first" },
  { value: "name:asc", label: "Name A–Z" },
];

export function dayOffset(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const fileUrl = (id: string, download = false) => `/api/v1/files/${id}${download ? "?download=1" : ""}`;

/** Media library: every uploaded file, where it is used, filters, bulk note and bulk delete. */
export function MediaLibrary() {
  const { data: me } = useMe();
  const admin = isAdmin(me);
  const projects = useProjects();
  const [scopePick, setScope] = useState<"all" | "mine" | null>(null);
  const scope = scopePick ?? (admin ? "all" : "mine");
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [kind, setKind] = useState(ALL);
  const [size, setSize] = useState(ALL);
  const [project, setProject] = useState(ALL);
  const [date, setDate] = useState(ALL);
  const [unused, setUnused] = useState(false);
  const [status, setStatus] = useState<"active" | "deleted">("active");
  const [sort, setSort] = useState(SORTS[0]!.value);
  const [selected, setSelected] = useState<Map<string, MediaItem>>(new Map());
  const [removing, setRemoving] = useState<MediaItem[]>([]);
  const [noting, setNoting] = useState<MediaItem[]>([]);
  const [linking, setLinking] = useState<MediaItem | null>(null);
  const [detail, setDetail] = useState<MediaItem | null>(null);
  const setNotes = useSetNotes();

  useEffect(() => {
    const t = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const filters: MediaFilters = useMemo(() => {
    const [s, d] = sort.split(":") as [MediaFilters["sort"], MediaFilters["dir"]];
    const days = date === ALL ? null : Number(date);
    return {
      scope: admin ? scope : "mine",
      kind: kind === ALL ? undefined : kind,
      min_size: size === ALL ? undefined : Number(size),
      project_id: project === ALL ? undefined : project,
      unused: unused || undefined,
      from: days && days > 0 ? dayOffset(-days) : undefined,
      to: days && days < 0 ? dayOffset(days) : undefined,
      q: q || undefined,
      status,
      sort: s,
      dir: d,
    };
  }, [admin, scope, kind, size, project, date, unused, q, status, sort]);

  const list = useMediaList(filters, !!me);
  const items = useMemo(() => list.data?.pages.flatMap((p) => p.items) ?? [], [list.data]);
  const total = list.data?.pages[0]?.total ?? 0;
  const totalBytes = list.data?.pages[0]?.total_bytes ?? 0;
  const filtered = kind !== ALL || size !== ALL || project !== ALL || date !== ALL || unused || !!q || status !== "active";


  const canManage = (i: MediaItem) => !!me && (admin || i.uploaded_by === me.user.user_id);
  const selectable = items.filter((i) => !i.deleted_at && canManage(i));
  const allOn = selectable.length > 0 && selectable.every((i) => selected.has(i.id));
  const toggle = (i: MediaItem) =>
    setSelected((s) => {
      const n = new Map(s);
      if (n.has(i.id)) n.delete(i.id);
      else n.set(i.id, i);
      return n;
    });
  const toggleAll = () => setSelected(allOn ? new Map() : new Map(selectable.map((i) => [i.id, i])));
  // only what is still loaded (filters may have changed) and not removed
  const loaded = new Map(items.map((i) => [i.id, i]));
  const sel = [...selected.keys()].map((id) => loaded.get(id)).filter((i): i is MediaItem => !!i && !i.deleted_at);
  const selBytes = sel.reduce((s, i) => s + Number(i.size), 0);

  const reset = () => {
    setSearch("");
    setKind(ALL);
    setSize(ALL);
    setProject(ALL);
    setDate(ALL);
    setUnused(false);
    setStatus("active");
  };

  return (
    <>
    <SettingsPage
        title="Media library"
        description={admin ? "Every uploaded file, where it is used, and how much space it takes." : "Files you uploaded, and where they are used."}
        actions={
          admin ? (
            <ToggleGroup type="single" variant="outline" size="sm" value={scope} onValueChange={(v) => v && setScope(v as "all" | "mine")}>
              <ToggleGroupItem value="all">All files</ToggleGroupItem>
              <ToggleGroupItem value="mine">My uploads</ToggleGroupItem>
            </ToggleGroup>
          ) : null
        }
      >
      <div className="space-y-4 pb-24">
        {admin ? (
          <>
            <StorageMeter className="hidden sm:block" />
            <StorageMeter compact className="sm:hidden" />
          </>
        ) : null}

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:max-w-xs">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name or note" className="h-8 pl-8 text-sm" aria-label="Search files" />
            </div>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <Select value={sort} onValueChange={setSort}>
                <SelectTrigger size="sm" className="h-8 w-auto gap-1.5 text-xs" aria-label="Sort">
                  <ArrowDownWideNarrow className="size-3.5 text-muted-foreground" />
                  <SelectValue />
                </SelectTrigger>
                <SelectContent align="end">
                  {SORTS.map((s) => (
                    <SelectItem key={s.value} value={s.value} className="text-xs">
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
              <FilterSelect value={kind} onChange={setKind} label="Type" options={[{ value: ALL, label: "All types" }, ...MEDIA_KINDS]} />
              <FilterSelect value={size} onChange={setSize} label="Size" options={SIZES} />
              <FilterSelect
                value={project}
                onChange={setProject}
                label="Project"
                options={[{ value: ALL, label: "All projects" }, ...(projects.data ?? []).map((p) => ({ value: p.id, label: `${p.key} · ${p.name}` }))]}
              />
              <FilterSelect value={date} onChange={setDate} label="Uploaded" options={DATES} />
              <FilterSelect value={status} onChange={(v) => setStatus(v as "active" | "deleted")} label="Status" options={[{ value: "active", label: "Stored" }, { value: "deleted", label: "Removed" }]} />
              <label className="flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md border px-2.5 text-xs whitespace-nowrap">
                <Switch checked={unused} onCheckedChange={setUnused} className="scale-90" aria-label="Unused only" />
                Unused only
              </label>
            </div>
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {list.isLoading ? (
              <Skeleton className="h-4 w-40" />
            ) : (
              <span className="tabular-nums">
                <span className="font-medium text-foreground">{total.toLocaleString()}</span> {total === 1 ? "file" : "files"} ·{" "}
                <span className="font-medium text-foreground">{prettyBytes(totalBytes)}</span>
                {status === "deleted" ? " (space already freed)" : ""}
              </span>
            )}
            {list.isFetching && !list.isLoading ? <Loader2 className="size-3 animate-spin" /> : null}
            {filtered ? (
              <Button variant="ghost" size="xs" className="ml-auto h-6 text-xs text-muted-foreground" onClick={reset}>
                <FilterX /> Clear filters
              </Button>
            ) : null}
          </div>
        </div>

        {list.isLoading ? (
          <div className="overflow-hidden rounded-xl border">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 border-t p-3 first:border-t-0">
                <Skeleton className="size-10 rounded-md" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3.5 w-1/3" />
                  <Skeleton className="h-3 w-1/4" />
                </div>
                <Skeleton className="hidden h-3.5 w-16 md:block" />
              </div>
            ))}
          </div>
        ) : list.error ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Couldn&apos;t load files</EmptyTitle>
              <EmptyDescription>{(list.error as Error).message}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : !items.length ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Images />
              </EmptyMedia>
              <EmptyTitle>{filtered ? "No files match these filters" : "No files yet"}</EmptyTitle>
              <EmptyDescription>
                {filtered
                  ? "Try another type, size or date, or clear the filters."
                  : "Files and images attached to tickets and docs show up here, with where each one is used."}
              </EmptyDescription>
            </EmptyHeader>
            {filtered ? (
              <Button variant="outline" size="sm" onClick={reset}>
                Clear filters
              </Button>
            ) : null}
          </Empty>
        ) : (
          <div className="overflow-hidden rounded-xl border">
            <div className="hidden grid-cols-[28px_minmax(0,2.4fr)_90px_minmax(0,1.6fr)_minmax(0,1fr)_100px_36px] items-center gap-3 border-b bg-muted/30 px-3 py-2 text-xs font-medium text-muted-foreground md:grid">
              <Checkbox checked={allOn} onCheckedChange={toggleAll} aria-label="Select all loaded files" disabled={!selectable.length} />
              <span>File</span>
              <span className="text-right">Size</span>
              <span>Used in</span>
              <span>Uploaded by</span>
              <span>Date</span>
              <span />
            </div>
            <ul>
              {items.map((i) => (
                <MediaRow
                  key={i.id}
                  item={i}
                  selected={selected.has(i.id)}
                  canManage={canManage(i)}
                  onToggle={() => toggle(i)}
                  onOpen={() => setDetail(i)}
                  onRemove={() => setRemoving([i])}
                  onNote={() => setNoting([i])}
                  onLink={() => setLinking(i)}
                />
              ))}
            </ul>
            {list.hasNextPage ? (
              <div className="flex justify-center border-t p-2">
                <Button variant="ghost" size="sm" onClick={() => list.fetchNextPage()} disabled={list.isFetchingNextPage}>
                  {list.isFetchingNextPage ? <Loader2 className="animate-spin" /> : null} Load more ({(total - items.length).toLocaleString()} left)
                </Button>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </SettingsPage>

      {sel.length ? (
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-3">
          <div className="flex max-w-full items-center gap-1 rounded-xl border bg-popover p-1.5 pl-3 text-sm shadow-lg">
            <span className="mr-1 whitespace-nowrap tabular-nums">
              <span className="font-medium">{sel.length}</span> selected · {prettyBytes(selBytes)}
            </span>
            <Button variant="ghost" size="sm" aria-label="Set note" onClick={() => setNoting(sel)}>
              <PencilLine /> <span className="hidden sm:inline">Set note</span>
            </Button>
            <Button variant="ghost" size="sm" aria-label="Remove" className="text-destructive hover:text-destructive" onClick={() => setRemoving(sel)}>
              <Trash2 /> <span className="hidden sm:inline">Remove</span>
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => setSelected(new Map())} aria-label="Clear selection">
              <X />
            </Button>
          </div>
        </div>
      ) : null}

      <RemoveFilesDialog
        files={removing}
        open={removing.length > 0}
        onOpenChange={(o) => !o && setRemoving([])}
        onDone={(ids) => {
          setSelected((s) => new Map([...s].filter(([id]) => !ids.includes(id))));
          if (detail && ids.includes(detail.id)) setDetail(null);
        }}
      />
      <NoteDialog
        ids={noting.map((n) => n.id)}
        initial={noting.length === 1 ? noting[0]!.note : ""}
        open={noting.length > 0}
        onOpenChange={(o) => !o && setNoting([])}
        pending={setNotes.isPending}
        onSave={(note) =>
          setNotes.mutate(
            { ids: noting.map((n) => n.id), note },
            {
              onSuccess: (r) => {
                const skipped = (r as { skipped?: string[] })?.skipped?.length ?? 0;
                toast.success(noting.length > 1 ? `Note saved on ${noting.length - skipped} files` : "Note saved");
                setNoting([]);
              },
            },
          )
        }
      />
      <LinkToDialog fileId={linking?.id ?? null} fileName={linking?.file_name} open={!!linking} onOpenChange={(o) => !o && setLinking(null)} />
      <DetailSheet
        item={detail ? (items.find((i) => i.id === detail.id) ?? detail) : null}
        canManage={detail ? canManage(detail) : false}
        onClose={() => setDetail(null)}
        onRemove={(i) => setRemoving([i])}
        onNote={(i) => setNoting([i])}
        onLink={(i) => setLinking(i)}
      />
    </>
  );
}

