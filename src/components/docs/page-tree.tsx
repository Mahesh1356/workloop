"use client";

import { siteOrigin } from "@/lib/client/site-url";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/app/link";
import { useRouter } from "next/navigation";
import { DndContext, DragOverlay, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent, type DragMoveEvent } from "@dnd-kit/core";
import { toast } from "sonner";
import { ButtonSpinner } from "@/components/common/pending-button";
import { PendingDot, pendingProps } from "@/components/common/pending";
import { ChevronRight, Copy, FilePlus2, Globe, MoreHorizontal, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import { buildTree, flattenTree, moveTarget, type DropWhere, type FlatNode } from "./tree-utils";
import { useCreateDoc, useDocsPending, useMoveDoc, useRenameDoc, useRestoreDoc, useTrashDoc } from "./hooks";
import { DocIcon } from "./pickers";
import type { TrashDoc, TreeDoc } from "./types";

const INDENT = 14;

function useCollapsed(spaceId: string) {
  const key = `wl-tree-collapsed:${spaceId}`;
  const [collapsed, setCollapsed] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set();
    try {
      return new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as string[]);
    } catch {
      return new Set();
    }
  });
  const toggle = (id: string, force?: boolean) =>
    setCollapsed((s) => {
      const n = new Set(s);
      const close = force ?? !n.has(id);
      if (close) n.add(id);
      else n.delete(id);
      try {
        localStorage.setItem(key, JSON.stringify([...n]));
      } catch {
        /* ignore */
      }
      return n;
    });
  return { collapsed, toggle };
}

type Props = {
  spaceId: string;
  docs: TreeDoc[];
  trash: TrashDoc[];
  activeId?: string;
  canEdit: boolean;
  onNavigate?: () => void;
};

/** Nested page tree: drag to reorder or nest, inline rename, sub-pages, trash. */
export function PageTree({ spaceId, docs, trash, activeId, canEdit, onNavigate }: Props) {
  const router = useRouter();
  const { collapsed, toggle } = useCollapsed(spaceId);
  const tree = useMemo(() => buildTree(docs), [docs]);
  const flat = useMemo(() => flattenTree(tree, collapsed), [tree, collapsed]);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ id: string; over: string | null; where: DropWhere } | null>(null);
  const create = useCreateDoc(spaceId);
  const move = useMoveDoc(spaceId);
  const rename = useRenameDoc(spaceId);
  const trashDoc = useTrashDoc(spaceId);
  const pending = useDocsPending(spaceId);

  // Open the ancestors of the active page.
  useEffect(() => {
    if (!activeId) return;
    const byId = new Map(docs.map((d) => [d.id, d]));
    let p = byId.get(activeId)?.parent_id;
    let guard = 0;
    while (p && guard++ < 60) {
      if (collapsed.has(p)) toggle(p, false);
      p = byId.get(p)?.parent_id ?? null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, docs]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  const addPage = (parentId: string | null) => {
    create.mutate(
      { parent_id: parentId },
      {
        onSuccess: ({ doc }) => {
          if (parentId) toggle(parentId, false);
          router.push(`/docs/${spaceId}/${doc.id}?new=1`);
          onNavigate?.();
        },
      },
    );
  };

  const onMove = (e: DragMoveEvent) => {
    const over = e.over;
    if (!over) return setDrag((d) => (d ? { ...d, over: null } : d));
    const y = (e.activatorEvent as PointerEvent).clientY + e.delta.y;
    const r = over.rect;
    const rel = (y - r.top) / Math.max(1, r.height);
    const where: DropWhere = rel < 0.28 ? "before" : rel > 0.72 ? "after" : "inside";
    setDrag({ id: String(e.active.id), over: String(over.id), where });
  };

  const onEnd = (e: DragEndEvent) => {
    const d = drag;
    setDrag(null);
    if (!d || !d.over || !e.over) return;
    const t = moveTarget(flat, d.id, d.over, d.where);
    if (!t) {
      if (d.id !== d.over) toast.error("A page can't go inside its own sub-page");
      return;
    }
    const cur = docs.find((x) => x.id === d.id);
    if (cur && cur.parent_id === t.parent_id && d.where !== "inside") {
      // Dropped where it already is?
      const sibs = flat.filter((n) => n.parent_id === t.parent_id);
      const i = sibs.findIndex((n) => n.id === d.id);
      if (sibs[i - 1]?.id === t.after_id && sibs[i + 1]?.id === t.before_id) return;
    }
    if (d.where === "inside") toggle(d.over, false);
    move.mutate({ id: d.id, ...t });
  };

  const dragged = drag ? docs.find((x) => x.id === drag.id) : null;

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center justify-between px-2 pt-1 pb-1">
        <span className="text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Pages</span>
        {canEdit ? (
          <button
            type="button"
            onClick={() => addPage(null)}
            disabled={create.isPending}
            aria-busy={pending.creating.has("") || undefined}
            className="inline-flex size-6 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground"
            title="New page"
            aria-label="New page"
          >
            {pending.creating.has("") ? <ButtonSpinner className="size-3.5" /> : <Plus className="size-4" />}
          </button>
        ) : null}
      </div>

      {flat.length === 0 ? (
        <p className="px-2 py-3 text-sm text-muted-foreground">{canEdit ? "No pages yet." : "This space has no pages yet."}</p>
      ) : (
        <DndContext sensors={sensors} onDragStart={(e) => setDrag({ id: String(e.active.id), over: null, where: "inside" })} onDragMove={onMove} onDragEnd={onEnd} onDragCancel={() => setDrag(null)}>
          <ul role="tree" aria-label="Pages" className="flex flex-col">
            {flat.map((n) => (
              <TreeRow
                key={n.id}
                node={n}
                spaceId={spaceId}
                active={n.id === activeId}
                collapsed={collapsed.has(n.id)}
                onToggle={() => toggle(n.id)}
                canEdit={canEdit}
                renaming={renaming === n.id}
                onRenameStart={() => setRenaming(n.id)}
                onRenameEnd={(title) => {
                  setRenaming(null);
                  if (title !== null && title.trim() && title.trim() !== n.title) rename.mutate({ id: n.id, title: title.trim() });
                }}
                onAddChild={() => addPage(n.id)}
                pending={pending.docs.has(n.id)}
                addingChild={pending.creating.has(n.id)}
                onTrash={() =>
                  trashDoc.mutate(n.id, {
                    onSuccess: ({ trashed }) => {
                      toast.success(trashed > 1 ? `Moved ${trashed} pages to the trash` : "Moved to the trash");
                      if (n.id === activeId) router.push(`/docs/${spaceId}`);
                    },
                  })
                }
                onNavigate={onNavigate}
                drop={drag && drag.over === n.id && drag.id !== n.id ? drag.where : null}
                dragging={drag?.id === n.id}
              />
            ))}
          </ul>
          <DragOverlay dropAnimation={null}>
            {dragged ? (
              <div className="flex translate-x-4 translate-y-4 items-center gap-2 rounded-md border bg-popover/95 px-2 py-1 text-sm shadow-lg">
                <DocIcon icon={dragged.icon} className="size-4 text-base" />
                <span className="max-w-48 truncate">{dragged.title || "Untitled"}</span>
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {canEdit && trash.length ? <TrashList spaceId={spaceId} trash={trash} /> : null}
    </div>
  );
}

function TreeRow({
  node,
  spaceId,
  active,
  collapsed,
  onToggle,
  canEdit,
  renaming,
  onRenameStart,
  onRenameEnd,
  onAddChild,
  onTrash,
  onNavigate,
  drop,
  dragging,
  pending,
  addingChild,
}: {
  pending?: boolean;
  addingChild?: boolean;
  node: FlatNode<TreeDoc>;
  spaceId: string;
  active: boolean;
  collapsed: boolean;
  onToggle: () => void;
  canEdit: boolean;
  renaming: boolean;
  onRenameStart: () => void;
  onRenameEnd: (title: string | null) => void;
  onAddChild: () => void;
  onTrash: () => void;
  onNavigate?: () => void;
  drop: DropWhere | null;
  dragging: boolean;
}) {
  const drag = useDraggable({ id: node.id, disabled: !canEdit || renaming || pending });
  const dropRef = useDroppable({ id: node.id, disabled: !canEdit });
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (renaming) inputRef.current?.select();
  }, [renaming]);
  const href = `/docs/${spaceId}/${node.id}`;

  return (
    <li
      role="treeitem"
      aria-selected={active}
      aria-expanded={node.hasChildren ? !collapsed : undefined}
      ref={(el) => {
        drag.setNodeRef(el);
        dropRef.setNodeRef(el);
      }}
      {...pendingProps(pending)}
      className={cn("relative", dragging && "opacity-40", pending && !dragging && "opacity-60")}
    >
      {drop === "before" ? <span className="pointer-events-none absolute inset-x-1 top-0 z-10 h-0.5 rounded bg-primary" style={{ left: 8 + node.depth * INDENT }} /> : null}
      {drop === "after" ? <span className="pointer-events-none absolute inset-x-1 bottom-0 z-10 h-0.5 rounded bg-primary" style={{ left: 8 + node.depth * INDENT }} /> : null}
      <div
        className={cn(
          "group/row flex h-8 items-center gap-1 rounded-md pr-1 text-sm transition-colors",
          active ? "bg-accent font-medium text-accent-foreground" : "text-foreground/85 hover:bg-accent/60",
          drop === "inside" && "bg-primary/10 ring-1 ring-primary/50",
        )}
        style={{ paddingLeft: 4 + node.depth * INDENT }}
        {...drag.attributes}
        {...drag.listeners}
        role="group"
        tabIndex={-1}
      >
        <button
          type="button"
          onClick={onToggle}
          className={cn(
            "inline-flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background/80 hover:text-foreground",
            !node.hasChildren && "pointer-events-none opacity-0",
          )}
          aria-label={collapsed ? "Expand" : "Collapse"}
          tabIndex={node.hasChildren ? 0 : -1}
        >
          <ChevronRight className={cn("size-3.5 transition-transform", !collapsed && "rotate-90")} />
        </button>
        <DocIcon icon={node.icon} className="size-4 text-[15px]" />
        {renaming ? (
          <input
            ref={inputRef}
            defaultValue={node.title}
            maxLength={300}
            aria-label="Page title"
            className="h-6 min-w-0 flex-1 rounded border bg-background px-1.5 text-sm outline-none focus:ring-2 focus:ring-ring/40"
            onKeyDown={(e) => {
              if (e.key === "Enter") onRenameEnd(e.currentTarget.value);
              if (e.key === "Escape") onRenameEnd(null);
              e.stopPropagation();
            }}
            onBlur={(e) => onRenameEnd(e.currentTarget.value)}
          />
        ) : (
          <Link
            href={href}
            onClick={onNavigate}
            onDoubleClick={(e) => {
              if (!canEdit) return;
              e.preventDefault();
              onRenameStart();
            }}
            className="min-w-0 flex-1 truncate py-1 outline-none focus-visible:underline"
            draggable={false}
          >
            {node.title || "Untitled"}
          </Link>
        )}
        <PendingDot show={pending || addingChild} />
        {node.is_public ? <Globe className="size-3 shrink-0 text-muted-foreground" aria-label="Public link on" /> : null}
        {canEdit && !renaming ? (
          <span className="flex shrink-0 items-center opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 max-md:opacity-100">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-background/80 hover:text-foreground" aria-label="Page actions">
                  <MoreHorizontal className="size-4" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-48">
                <DropdownMenuItem onSelect={onRenameStart}><Pencil /> Rename</DropdownMenuItem>
                <DropdownMenuItem onSelect={onAddChild}><FilePlus2 /> Add sub-page</DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => {
                    void navigator.clipboard.writeText(`${siteOrigin()}${href}`);
                    toast.success("Link copied");
                  }}
                >
                  <Copy /> Copy link
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={onTrash}><Trash2 /> Move to trash</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <button type="button" onClick={onAddChild} className="inline-flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-background/80 hover:text-foreground" aria-label="Add sub-page" title="Add sub-page">
              <Plus className="size-4" />
            </button>
          </span>
        ) : null}
      </div>
    </li>
  );
}

function TrashList({ spaceId, trash }: { spaceId: string; trash: TrashDoc[] }) {
  const restore = useRestoreDoc(spaceId);
  const pending = useDocsPending(spaceId);
  return (
    <Collapsible className="mt-3 border-t pt-2">
      <CollapsibleTrigger className="group flex w-full items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-accent/60 hover:text-foreground">
        <ChevronRight className="size-3.5 transition-transform group-data-[state=open]:rotate-90" />
        <Trash2 className="size-3.5" /> Trash <span className="ml-auto tabular-nums">{trash.length}</span>
      </CollapsibleTrigger>
      <CollapsibleContent className="mt-1 space-y-0.5">
        {trash.map((t) => (
          <div key={t.id} className="group/t flex h-7 items-center gap-2 rounded-md pr-1 pl-7 text-sm text-muted-foreground hover:bg-accent/60">
            <DocIcon icon={t.icon} className="size-3.5 text-sm" />
            <Link href={`/docs/${spaceId}/${t.id}`} className="min-w-0 flex-1 truncate hover:text-foreground">{t.title || "Untitled"}</Link>
            <button
              type="button"
              onClick={() => restore.mutate(t.id)}
              disabled={pending.docs.has(t.id)}
              aria-busy={pending.docs.has(t.id) || undefined}
              className={cn(
                "inline-flex size-6 items-center justify-center rounded opacity-0 group-hover/t:opacity-100 hover:bg-background hover:text-foreground max-md:opacity-100",
                pending.docs.has(t.id) && "opacity-100",
              )}
              title="Restore"
              aria-label={`Restore ${t.title}`}
            >
              {pending.docs.has(t.id) ? <ButtonSpinner className="size-3.5" /> : <RotateCcw className="size-3.5" />}
            </button>
          </div>
        ))}
        <p className="px-2 pt-1 text-2xs text-muted-foreground/80">Pages in the trash are deleted for good after 30 days.</p>
      </CollapsibleContent>
    </Collapsible>
  );
}
