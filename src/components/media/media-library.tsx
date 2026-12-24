"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "@/components/app/link";
import {
  ArrowDownWideNarrow,
  Download,
  ExternalLink,
  FileText,
  FilterX,
  Images,
  Link2,
  Link2Off,
  Loader2,
  MoreHorizontal,
  PencilLine,
  Search,
  Ticket,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ButtonSpinner } from "@/components/common/pending-button";
import { SettingsPage } from "@/components/settings/settings-nav";
import { UserAvatar } from "@/components/common/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { FileThumb } from "@/components/files/file-thumb";
import { isAdmin, useMe, useProjects } from "@/lib/client/hooks";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { MB, MEDIA_KINDS, prettyBytes } from "@/lib/shared/file-rules";
import { cn } from "@/lib/utils";
import { useMediaList, useSetNotes, useUnlinkMedia } from "./hooks";
import { LinkToDialog } from "./link-dialog";
import { NoteDialog, RemoveFilesDialog } from "./remove-dialog";
import { StorageMeter } from "./storage-meter";
import { usedInHref, type MediaFilters, type MediaItem, type UsedIn } from "./types";

const ALL = "__all";
const SIZES = [
  { value: ALL, label: "Any size" },
  { value: String(1 * MB), label: "Over 1 MB" },
  { value: String(5 * MB), label: "Over 5 MB" },
  { value: String(10 * MB), label: "Over 10 MB" },
  { value: String(25 * MB), label: "Over 25 MB" },
];
const DATES = [
  { value: ALL, label: "Any time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "-90", label: "Older than 90 days" },
  { value: "-365", label: "Older than a year" },
];
const SORTS = [
  { value: "created_at:desc", label: "Newest first" },
  { value: "created_at:asc", label: "Oldest first" },
  { value: "size:desc", label: "Largest first" },
  { value: "size:asc", label: "Smallest first" },
  { value: "name:asc", label: "Name A–Z" },
];

function dayOffset(days: number) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const fileUrl = (id: string, download = false) => `/api/v1/files/${id}${download ? "?download=1" : ""}`;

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
        wide
        title="Media library"
        description={admin ? "Every uploaded file, where it is used, and how much space it takes." : "Files you uploaded, and where they are used."}
        actions={
          admin ? (
            <ToggleGroup type="single" variant="outline" size="sm" value={scope} onValueChange={(v) => v && setScope(v as "all" | "mine")}>
              <ToggleGroupItem value="all" className="px-3 text-xs">All files</ToggleGroupItem>
              <ToggleGroupItem value="mine" className="px-3 text-xs">My uploads</ToggleGroupItem>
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

const KIND_LABEL: Record<string, string> = { image: "Image", pdf: "PDF", document: "Document", archive: "Archive", design: "Design file", video: "Video", other: "File" };
function typeLabel(i: MediaItem) {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(i.file_name)?.[1]?.toUpperCase();
  const k = KIND_LABEL[i.kind] ?? "File";
  return ext && k.toUpperCase() !== ext ? `${k} · ${ext}` : k;
}

function FilterSelect({ value, onChange, label, options }: { value: string; onChange: (v: string) => void; label: string; options: { value: string; label: string }[] }) {
  const active = value !== ALL && !(label === "Status" && value === "active");
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" className={cn("h-8 w-auto max-w-56 shrink-0 gap-1.5 text-xs", active && "border-primary/40 bg-primary/5 text-foreground")} aria-label={label}>
        <span className="text-muted-foreground">{label}:</span>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} className="text-xs">
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function UsedInChip({ u }: { u: UsedIn }) {
  return (
    <Link
      href={usedInHref(u)}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md border bg-background px-1.5 py-0.5 text-xs hover:bg-accent",
        u.trashed && "text-muted-foreground line-through",
      )}
      title={`${u.key ? `${u.key} ` : ""}${u.title}${u.via === "link" ? " (linked)" : ""}${u.trashed ? " (in trash)" : ""}`}
    >
      {u.type === "ticket" ? <Ticket className="size-3 shrink-0 text-muted-foreground" /> : <FileText className="size-3 shrink-0 text-muted-foreground" />}
      {u.key ? <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{u.key}</span> : null}
      <span className="truncate">{u.title}</span>
      {u.via === "link" ? <Link2 className="size-3 shrink-0 text-muted-foreground" /> : null}
    </Link>
  );
}

function UsedInCell({ item, limit = 2 }: { item: MediaItem; limit?: number }) {
  if (!item.used_in.length) return <span className="text-xs text-muted-foreground">Not used</span>;
  const shown = item.used_in.slice(0, limit);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      {shown.map((u) => (
        <UsedInChip key={`${u.type}:${u.id}:${u.via}`} u={u} />
      ))}
      {item.used_in.length > limit ? <span className="text-xs text-muted-foreground">+{item.used_in.length - limit}</span> : null}
      {!item.in_use ? (
        <Badge variant="outline" className="h-5 px-1.5 text-[10px] text-amber-700 dark:text-amber-300">
          Unused
        </Badge>
      ) : null}
    </div>
  );
}

function RowMenu({ item, canManage, onRemove, onNote, onLink }: { item: MediaItem; canManage: boolean; onRemove: () => void; onNote: () => void; onLink: () => void }) {
  if (item.deleted_at) return <span />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-xs" className="text-muted-foreground" aria-label={`Actions for ${item.file_name}`} onClick={(e) => e.stopPropagation()}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem asChild>
          <a href={fileUrl(item.id)} target="_blank" rel="noopener noreferrer">
            <ExternalLink /> Open
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <a href={fileUrl(item.id, true)}>
            <Download /> Download
          </a>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onLink}>
          <Link2 /> Use in another ticket or doc
        </DropdownMenuItem>
        {canManage ? (
          <>
            <DropdownMenuItem onSelect={onNote}>
              <PencilLine /> {item.note ? "Edit note" : "Add note"}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onRemove}>
              <Trash2 /> Remove file
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MediaRow({
  item: i,
  selected,
  canManage,
  onToggle,
  onOpen,
  onRemove,
  onNote,
  onLink,
}: {
  item: MediaItem;
  selected: boolean;
  canManage: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onRemove: () => void;
  onNote: () => void;
  onLink: () => void;
}) {
  const removed = !!i.deleted_at;
  const check = (
    <Checkbox
      checked={selected}
      onCheckedChange={onToggle}
      onClick={(e) => e.stopPropagation()}
      disabled={removed || !canManage}
      aria-label={`Select ${i.file_name}`}
    />
  );
  return (
    <li
      className={cn("cursor-pointer border-t text-sm transition-colors first:border-t-0 hover:bg-accent/40", selected && "bg-primary/5 hover:bg-primary/10")}
      onClick={onOpen}
    >
      {/* desktop */}
      <div className="hidden grid-cols-[28px_minmax(0,2.4fr)_90px_minmax(0,1.6fr)_minmax(0,1fr)_100px_36px] items-center gap-3 px-3 py-2 md:grid">
        {check}
        <div className="flex min-w-0 items-center gap-3">
          <FileThumb id={i.id} mime={i.mime} fileName={i.file_name} hasThumb={i.has_thumb} deleted={removed} />
          <div className="min-w-0">
            <p className={cn("truncate font-medium", removed && "text-muted-foreground line-through")}>{i.file_name}</p>
            <p className="truncate text-xs text-muted-foreground">
              {removed ? `Removed ${relativeTime(i.deleted_at)}${i.deleted_by_name ? ` by ${i.deleted_by_name}` : ""}` : null}
              {removed && i.note ? " · " : null}
              {i.note ? <span className="italic">{i.note}</span> : removed ? null : <span>{typeLabel(i)}{i.width && i.height ? ` · ${i.width}×${i.height}` : ""}</span>}
            </p>
          </div>
        </div>
        <span className="text-right text-[13px] tabular-nums">{prettyBytes(i.size)}</span>
        <UsedInCell item={i} />
        <span className="flex min-w-0 items-center gap-1.5 text-[13px]">
          <UserAvatar user={{ user_id: i.uploaded_by ?? undefined, display_name: i.uploader_name, avatar_path: i.uploader_avatar }} size="xs" />
          <span className="truncate">{i.uploader_name ?? "Former member"}</span>
        </span>
        <span className="text-[13px] text-muted-foreground" title={formatMoment(i.created_at)}>
          {relativeTime(i.created_at)}
        </span>
        <RowMenu item={i} canManage={canManage} onRemove={onRemove} onNote={onNote} onLink={onLink} />
      </div>
      {/* phone */}
      <div className="flex gap-3 px-3 py-2.5 md:hidden">
        <div className="pt-2.5">{check}</div>
        <FileThumb id={i.id} mime={i.mime} fileName={i.file_name} hasThumb={i.has_thumb} deleted={removed} className="size-12" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start gap-2">
            <p className={cn("min-w-0 flex-1 truncate font-medium", removed && "text-muted-foreground line-through")}>{i.file_name}</p>
            <RowMenu item={i} canManage={canManage} onRemove={onRemove} onNote={onNote} onLink={onLink} />
          </div>
          <p className="truncate text-xs text-muted-foreground">
            {prettyBytes(i.size)} · {i.uploader_name ?? "Former member"} · {relativeTime(i.created_at)}
          </p>
          {i.note ? <p className="truncate text-xs italic text-muted-foreground">{i.note}</p> : null}
          <UsedInCell item={i} limit={1} />
        </div>
      </div>
    </li>
  );
}

function DetailSheet({
  item,
  canManage,
  onClose,
  onRemove,
  onNote,
  onLink,
}: {
  item: MediaItem | null;
  canManage: boolean;
  onClose: () => void;
  onRemove: (i: MediaItem) => void;
  onNote: (i: MediaItem) => void;
  onLink: (i: MediaItem) => void;
}) {
  const unlink = useUnlinkMedia();
  const isImg = !!item && item.kind === "image" && item.mime !== "image/svg+xml";
  return (
    <Sheet open={!!item} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-md">
        {item ? (
          <>
            <SheetHeader className="border-b p-4 pr-10">
              <SheetTitle className="truncate">{item.file_name}</SheetTitle>
              <SheetDescription>
                {prettyBytes(item.size)} · {typeLabel(item)}
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-5 p-4">
              <div className="flex min-h-40 items-center justify-center overflow-hidden rounded-lg border bg-muted/40">
                {item.deleted_at ? (
                  <div className="p-6 text-center text-sm text-muted-foreground">
                    <p className="font-medium">{item.kind === "image" ? "Image removed" : "File removed"}</p>
                    {item.note ? <p className="mt-1">{item.note}</p> : null}
                  </div>
                ) : isImg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fileUrl(item.id)} alt={item.note ?? item.file_name} className="max-h-72 w-full object-contain" />
                ) : (
                  <FileThumb id={item.id} mime={item.mime} fileName={item.file_name} hasThumb={false} className="size-16 [&_svg]:size-7" />
                )}
              </div>

              <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-[13px]">
                <dt className="text-muted-foreground">Uploaded by</dt>
                <dd className="flex items-center gap-1.5">
                  <UserAvatar user={{ user_id: item.uploaded_by ?? undefined, display_name: item.uploader_name, avatar_path: item.uploader_avatar }} size="xs" />
                  {item.uploader_name ?? "Former member"}
                </dd>
                <dt className="text-muted-foreground">Uploaded</dt>
                <dd>{formatMoment(item.created_at)}</dd>
                {item.width && item.height ? (
                  <>
                    <dt className="text-muted-foreground">Dimensions</dt>
                    <dd>
                      {item.width} × {item.height}
                    </dd>
                  </>
                ) : null}
                {item.deleted_at ? (
                  <>
                    <dt className="text-muted-foreground">Removed</dt>
                    <dd>
                      {formatMoment(item.deleted_at)}
                      {item.deleted_by_name ? ` by ${item.deleted_by_name}` : ""}
                    </dd>
                  </>
                ) : null}
                <dt className="text-muted-foreground">Note</dt>
                <dd className={cn(!item.note && "text-muted-foreground")}>{item.note ?? "No note"}</dd>
              </dl>

              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Used in</p>
                {item.used_in.length ? (
                  <ul className="overflow-hidden rounded-lg border">
                    {item.used_in.map((u) => (
                      <li key={`${u.type}:${u.id}:${u.via}`} className="flex items-center gap-2 border-t px-2.5 py-2 text-[13px] first:border-t-0">
                        {u.type === "ticket" ? <Ticket className="size-3.5 shrink-0 text-muted-foreground" /> : <FileText className="size-3.5 shrink-0 text-muted-foreground" />}
                        <Link href={usedInHref(u)} className={cn("min-w-0 flex-1 truncate hover:underline", u.trashed && "text-muted-foreground line-through")}>
                          {u.key ? <span className="mr-1.5 font-mono text-xs text-muted-foreground">{u.key}</span> : null}
                          {u.title}
                        </Link>
                        {u.via === "link" ? (
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            className="text-muted-foreground"
                            aria-label={`Unlink from ${u.key ?? u.title}`}
                            title="Unlink (the file stays)"
                            onClick={() => unlink.mutate({ id: item.id, linkId: u.link_id! }, { onSuccess: () => toast.success("Unlinked") })}
                            disabled={unlink.isPending && unlink.variables?.linkId === u.link_id}
                          >
                            {unlink.isPending && unlink.variables?.linkId === u.link_id ? <ButtonSpinner /> : <Link2Off />}
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">uploaded here</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-muted-foreground">Not used anywhere you can see.</p>
                )}
              </div>

              {!item.deleted_at ? (
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" asChild>
                    <a href={fileUrl(item.id, true)}>
                      <Download /> Download
                    </a>
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => onLink(item)}>
                    <Link2 /> Use elsewhere
                  </Button>
                  {canManage ? (
                    <>
                      <Button variant="outline" size="sm" onClick={() => onNote(item)}>
                        <PencilLine /> Note
                      </Button>
                      <Button variant="outline" size="sm" className="text-destructive hover:text-destructive" onClick={() => onRemove(item)}>
                        <Trash2 /> Remove
                      </Button>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
