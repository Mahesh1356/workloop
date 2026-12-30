"use client";

import Link from "@/components/app/link";
import { Download, ExternalLink, Link2, Link2Off, MoreHorizontal, PencilLine, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ButtonSpinner } from "@/components/common/pending-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FileThumb } from "@/components/files/file-thumb";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { prettyBytes } from "@/lib/shared/file-rules";
import { cn } from "@/lib/utils";
import { useUnlinkMedia } from "../hooks";
import { usedInHref, type MediaItem, type UsedIn } from "../types";
import { UsedInIcon, UsedInLabel, usedInText } from "../used-in";
import { ALL, fileUrl } from "./main";

export const KIND_LABEL: Record<string, string> = { image: "Image", pdf: "PDF", document: "Document", archive: "Archive", design: "Design file", video: "Video", other: "File" };
export function typeLabel(i: MediaItem) {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(i.file_name)?.[1]?.toUpperCase();
  const k = KIND_LABEL[i.kind] ?? "File";
  return ext && k.toUpperCase() !== ext ? `${k} · ${ext}` : k;
}

export function FilterSelect({ value, onChange, label, options }: { value: string; onChange: (v: string) => void; label: string; options: { value: string; label: string }[] }) {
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

export function UsedInChip({ u }: { u: UsedIn }) {
  return (
    <Link
      href={usedInHref(u)}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-md border bg-background px-1.5 py-0.5 text-xs hover:bg-accent",
      )}
      title={`Open ${usedInText(u)}`}
    >
      <UsedInIcon u={u} />
      <UsedInLabel u={u} />
      {u.via === "link" ? <Link2 className="size-3 shrink-0 text-muted-foreground" /> : null}
    </Link>
  );
}

export function UsedInCell({ item, limit = 2 }: { item: MediaItem; limit?: number }) {
  if (!item.used_in.length) return <span className="text-xs text-muted-foreground">Not used</span>;
  const shown = item.used_in.slice(0, limit);
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      {shown.map((u) => (
        <UsedInChip key={`${u.type}:${u.id}:${u.via}`} u={u} />
      ))}
      {item.used_in.length > limit ? <span className="text-xs text-muted-foreground">+{item.used_in.length - limit}</span> : null}
      {!item.in_use ? (
        <Badge variant="warning" className="h-5 px-1.5 text-3xs">
          Unused
        </Badge>
      ) : null}
    </div>
  );
}

export function RowMenu({ item, canManage, onRemove, onNote, onLink }: { item: MediaItem; canManage: boolean; onRemove: () => void; onNote: () => void; onLink: () => void }) {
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

export function MediaRow({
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
        <span className="text-right text-ui tabular-nums">{prettyBytes(i.size)}</span>
        <UsedInCell item={i} />
        <span className="flex min-w-0 items-center gap-1.5 text-ui">
          <UserAvatar user={{ user_id: i.uploaded_by ?? undefined, display_name: i.uploader_name, avatar_path: i.uploader_avatar }} size="xs" />
          <span className="truncate">{i.uploader_name ?? "Former member"}</span>
        </span>
        <span className="text-ui text-muted-foreground" title={formatMoment(i.created_at)}>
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

export function DetailSheet({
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

              <dl className="grid grid-cols-[110px_1fr] gap-y-2 text-ui">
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
                      <li key={`${u.type}:${u.id}:${u.via}`} className="flex items-center gap-2 border-t px-2.5 py-2 text-ui first:border-t-0">
                        <UsedInIcon u={u} className="size-3.5" />
                        <Link href={usedInHref(u)} title={`Open ${usedInText(u)}`} className="flex min-w-0 flex-1 hover:underline">
                          <UsedInLabel u={u} />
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
                          <span className="text-2xs text-muted-foreground">uploaded here</span>
                        )}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-ui text-muted-foreground">Not used anywhere you can see.</p>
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
