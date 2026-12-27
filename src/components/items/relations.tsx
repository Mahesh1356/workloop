"use client";

import { DocIcon } from "@/components/docs/pickers";

import { useState, type ReactNode } from "react";
import Link from "@/components/app/link";
import { ChevronDown, Link2, Paperclip, Plus, X, File as FileIcon, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { errorText } from "@/lib/client/action-toast";
import { Progress } from "@/components/ui/progress";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ItemKey } from "@/components/common/chips";
import { StatusIcon, TypeIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { fileUrl, usePeople } from "@/lib/client/hooks";
import { get } from "@/lib/client/api";
import { useQuery } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { SectionCount, SectionIcon } from "@/components/common/section-icon";
import { progressColor } from "@/lib/shared/progress-tone";
import { useCreateItem, useLinkMutations, usePendingItem, useUpdateItem } from "./hooks";
import { StatusPicker, personName } from "./pickers";
import type { Attachment, DocLink, ItemDetail, ItemLink, ItemRow, LinkKind, ProjectMeta } from "./types";

export function Section({ title, count, actions, children, className }: { title: string; count?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(true);
  return (
    <section className={cn("border-t pt-4", className)} data-testid={`section-${title.toLowerCase().replace(/\s+/g, "-")}`}>
      <div className="mb-2 flex items-center gap-2">
        <button type="button" onClick={() => setOpen((o) => !o)} className="group flex items-center gap-1.5 text-ui font-medium text-foreground">
          <ChevronDown className={cn("size-3.5 text-muted-foreground transition-transform", !open && "-rotate-90")} />
          <SectionIcon title={title} />
          {title}
          {count !== undefined ? <SectionCount title={title} count={count} /> : null}
        </button>
        <div className="ml-auto flex items-center gap-1">{actions}</div>
      </div>
      {open ? children : null}
    </section>
  );
}

/* ------------------------------------------------------------------ sub-tasks */

export function SubtasksSection({ detail, meta, canEdit, onOpen }: { detail: ItemDetail; meta: ProjectMeta | undefined; canEdit: boolean; onOpen: (key: string, n: number) => void }) {
  const { item, subtasks } = detail;
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const create = useCreateItem();
  const update = useUpdateItem();
  const { data: people } = usePeople();
  const done = subtasks.filter((s) => s.status_category === "done").length;
  const pct = subtasks.length ? Math.round((done / subtasks.length) * 100) : 0;

  const add = async () => {
    const t = title.trim();
    if (!t) return;
    try {
      const r = await create.mutateAsync({ projectKey: item.project_key, title: t, parent_id: item.id, sprint_id: item.sprint_id, milestone_id: item.milestone_id });
      setTitle("");
      toast.success(r?.item?.key ? `Sub-task ${r.item.key} added` : "Sub-task added");
    } catch (e) {
      toast.error(errorText(e, "Couldn't add sub-task"));
    }
  };

  return (
    <Section
      title="Sub-tasks"
      count={subtasks.length ? `${done}/${subtasks.length}` : undefined}
      actions={
        canEdit ? (
          <Button variant="ghost" size="xs" onClick={() => setAdding(true)} className="text-muted-foreground">
            <Plus /> Add
          </Button>
        ) : null
      }
    >
      {subtasks.length ? (
        <div className="mb-2 flex items-center gap-3">
          <Progress value={pct} className="h-1.5 flex-1" color={progressColor(pct)} />
          <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{pct}%</span>
        </div>
      ) : null}
      <div className="overflow-hidden rounded-lg border empty:hidden">
        {subtasks.map((s) => (
          <SubtaskRow key={s.id} s={s} meta={meta} canEdit={canEdit} onOpen={onOpen} assignee={personName(people, s.assignee_id)} onStatus={(status_id) => update.mutate({ item: s, patch: { status_id } })} />
        ))}
        {adding ? (
          <form
            className="flex items-center gap-2 border-t px-2.5 py-1.5 first:border-t-0"
            onSubmit={(e) => {
              e.preventDefault();
              add();
            }}
          >
            <Plus className="size-4 text-muted-foreground" />
            <input
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && (setAdding(false), setTitle(""))}
              onBlur={() => !title.trim() && setAdding(false)}
              placeholder="Sub-task title, then Enter"
              className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              maxLength={500}
            />
            <PendingButton type="submit" size="xs" disabled={!title.trim()} pending={create.isPending}>
              Add
            </PendingButton>
          </form>
        ) : null}
      </div>
      {!subtasks.length && !adding ? <p className="text-ui text-muted-foreground">Break this ticket into smaller steps.</p> : null}
    </Section>
  );
}

function SubtaskRow({ s, meta, canEdit, onOpen, assignee, onStatus }: { s: ItemRow; meta: ProjectMeta | undefined; canEdit: boolean; onOpen: (k: string, n: number) => void; assignee: ReturnType<typeof personName>; onStatus: (id: string) => void }) {
  const type = meta?.types.find((t) => t.id === s.type_id);
  const saving = usePendingItem(s.id).size > 0;
  return (
    <div {...pendingProps(saving)} className={cn("flex items-center gap-2 border-t px-1.5 py-1 first:border-t-0 hover:bg-accent/40", pendingClass(saving))}>
      <StatusPicker meta={meta} value={s.status_id} onChange={onStatus} variant="icon" disabled={!canEdit} />
      <button type="button" onClick={() => onOpen(s.project_key, s.number)} className="flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm">
        <TypeIcon icon={type?.icon} color={type?.color} title={type?.name} />
        <ItemKey>{s.key}</ItemKey>
        <span className={cn("truncate", s.status_category === "done" && "text-muted-foreground line-through")}>{s.title}</span>
      </button>
      <PendingDot show={saving} />
      {assignee ? <UserAvatar user={assignee} size="xs" className="mr-1" /> : null}
    </div>
  );
}

/* ------------------------------------------------------------------ links */

const LINK_LABEL: Record<LinkKind, string> = {
  blocks: "Blocks",
  blocked_by: "Blocked by",
  relates: "Relates to",
  duplicates: "Duplicates",
  duplicated_by: "Duplicated by",
};

type SearchHit = { type: string; id: string; key: string | null; title: string };

export function LinksSection({ detail, canEdit, onOpen }: { detail: ItemDetail; canEdit: boolean; onOpen: (key: string, n: number) => void }) {
  const { item, links } = detail;
  const m = useLinkMutations(item.project_key, item.number, item.id);
  const groups = (Object.keys(LINK_LABEL) as LinkKind[]).map((k) => [k, links.filter((l) => l.kind === k)] as const).filter(([, l]) => l.length);
  return (
    <Section title="Links" count={links.length || undefined} actions={canEdit ? <AddLink onAdd={(b) => m.add.mutateAsync(b)} excludeId={item.id} /> : null}>
      {groups.length ? (
        <div className="space-y-3">
          {groups.map(([kind, list]) => (
            <div key={kind}>
              <div className="mb-1 text-xs font-medium text-muted-foreground">{LINK_LABEL[kind]}</div>
              <div className="overflow-hidden rounded-lg border">
                {list.map((l) => (
                  <LinkRow key={l.id} l={l} canEdit={canEdit} onOpen={onOpen} removing={m.remove.isPending && m.remove.variables === l.id} onRemove={() => m.remove.mutate(l.id)} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-ui text-muted-foreground">Link tickets that block, relate to or duplicate this one.</p>
      )}
    </Section>
  );
}

function LinkRow({ l, canEdit, onOpen, onRemove, removing }: { l: ItemLink; canEdit: boolean; onOpen: (k: string, n: number) => void; onRemove: () => void; removing?: boolean }) {
  return (
    <div {...pendingProps(removing)} className={cn("group flex items-center gap-2 border-t px-2.5 py-1.5 first:border-t-0 hover:bg-accent/40", pendingClass(removing))}>
      {l.item.status ? <StatusIcon category={l.item.status.category} color={l.item.status.color} /> : null}
      <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm" onClick={() => l.item.project_key && onOpen(l.item.project_key, l.item.number)}>
        <ItemKey>{l.item.key}</ItemKey>
        <span className={cn("truncate", l.item.deleted_at && "text-muted-foreground line-through")}>{l.item.title}</span>
      </button>
      {canEdit ? (
        <PendingButton variant="ghost" size="icon-xs" aria-label="Remove link" pending={removing} className={cn("opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-60", removing && "opacity-100")} onClick={onRemove}>
          <X />
        </PendingButton>
      ) : null}
    </div>
  );
}

function AddLink({ onAdd, excludeId }: { onAdd: (b: { kind: string; target_id: string }) => Promise<unknown>; excludeId: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<LinkKind>("relates");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState<string | null>(null);
  const { data, isFetching } = useQuery({
    queryKey: ["link-search", q],
    queryFn: ({ signal }) => get<{ results: SearchHit[] }>(`/search?q=${encodeURIComponent(q)}&limit=12`, signal),
    enabled: open && q.trim().length > 0,
    staleTime: 10_000,
  });
  const hits = (data?.results ?? []).filter((h) => h.type === "work_item" && h.id !== excludeId);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <PendingButton variant="ghost" size="xs" className="text-muted-foreground" pending={!!adding && !open}>
          <Link2 /> Link
        </PendingButton>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b p-2">
          <Select value={kind} onValueChange={(v) => setKind(v as LinkKind)}>
            <SelectTrigger size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(LINK_LABEL) as LinkKind[]).map((k) => (
                <SelectItem key={k} value={k}>
                  {LINK_LABEL[k]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Command shouldFilter={false}>
          <CommandInput placeholder="Search by key or title…" value={q} onValueChange={setQ} className="h-9" />
          <CommandList className="max-h-64">
            {q && !isFetching && !hits.length ? <div className="py-4 text-center text-sm text-muted-foreground">No tickets found</div> : null}
            {!q ? <div className="py-4 text-center text-sm text-muted-foreground">Type a ticket key or words from its title</div> : null}
            <CommandGroup>
              {hits.map((h) => (
                <CommandItem
                  key={h.id}
                  value={h.id}
                  disabled={!!adding}
                  {...pendingProps(adding === h.id)}
                  className={pendingClass(adding === h.id)}
                  onSelect={async () => {
                    if (adding) return;
                    setAdding(h.id);
                    try {
                      await onAdd({ kind, target_id: h.id });
                      setOpen(false);
                      setQ("");
                    } catch {
                      /* toasted by the mutation */
                    } finally {
                      setAdding(null);
                    }
                  }}
                >
                  <ItemKey className="w-16">{h.key}</ItemKey>
                  <span className="truncate">{h.title}</span>
                  <PendingDot show={adding === h.id} className="ml-auto" />
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ------------------------------------------------------------------ attachments and docs */

function prettySize(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function AttachmentsSection({ attachments, canEdit, onAttach }: { attachments: Attachment[]; canEdit: boolean; onAttach?: () => void }) {
  return (
    <Section
      title="Attachments"
      count={attachments.length || undefined}
      actions={
        canEdit ? (
          <Button
            variant="ghost"
            size="xs"
            className="text-muted-foreground"
            onClick={() => (onAttach ? onAttach() : toast.info("File uploads arrive with the media library."))}
          >
            <Paperclip /> Attach
          </Button>
        ) : null
      }
    >
      {attachments.length ? (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {attachments.map((a) => {
            const isImage = a.mime.startsWith("image/");
            return (
              <a
                key={a.id}
                href={fileUrl(a.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2.5 rounded-lg border p-2 text-sm transition-colors hover:bg-accent/50"
              >
                {isImage && a.thumb_path ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fileUrl(a.id, true)} alt="" className="size-10 shrink-0 rounded-md border object-cover" loading="lazy" />
                ) : (
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
                    {isImage ? <ImageIcon className="size-4" /> : <FileIcon className="size-4" />}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block truncate font-medium">{a.file_name}</span>
                  <span className="block text-xs text-muted-foreground">{prettySize(a.size)}</span>
                </span>
              </a>
            );
          })}
        </div>
      ) : (
        <p className="text-ui text-muted-foreground">No files yet.</p>
      )}
    </Section>
  );
}

export function DocsSection({ docs }: { docs: DocLink[] }) {
  if (!docs.length) return null;
  return (
    <Section title="Linked docs" count={docs.length}>
      <div className="overflow-hidden rounded-lg border">
        {docs.map((d) => (
          <Link key={d.id} href={`/docs/${d.space_id}/${d.id}`} className="flex items-center gap-2 border-t px-2.5 py-2 text-sm first:border-t-0 hover:bg-accent/40">
            <DocIcon icon={d.icon} className="size-4 text-sm" />
            <span className="truncate">{d.title}</span>
          </Link>
        ))}
      </div>
    </Section>
  );
}
