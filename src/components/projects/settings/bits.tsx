"use client";

import { useState, type ReactNode } from "react";
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToVerticalAxisModifier } from "./modifiers";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";

/** Vertical drag-to-reorder list (mouse, touch and keyboard). Calls onReorder with the new id order. */
export function SortableList<T extends { id: string }>({
  items,
  onReorder,
  disabled,
  children,
  className,
  isPending,
}: {
  items: T[];
  onReorder: (ids: string[]) => void;
  disabled?: boolean;
  children: (item: T, handle: ReactNode) => ReactNode;
  className?: string;
  /** A change to this row is still being saved: the row is dimmed. */
  isPending?: (item: T) => boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const ids = items.map((i) => i.id);
    const from = ids.indexOf(String(e.active.id));
    const to = ids.indexOf(String(e.over.id));
    if (from < 0 || to < 0) return;
    onReorder(arrayMove(ids, from, to));
  };
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd} modifiers={[restrictToVerticalAxisModifier]}>
      <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy} disabled={disabled}>
        <ul className={cn("divide-y rounded-lg border bg-card", className)}>
          {items.map((item) => (
            <SortableRow key={item.id} id={item.id} disabled={disabled} pending={isPending?.(item)}>
              {(handle) => children(item, handle)}
            </SortableRow>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  );
}

function SortableRow({ id, disabled, pending, children }: { id: string; disabled?: boolean; pending?: boolean; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const handle = disabled ? (
    <span className="w-5" />
  ) : (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      className="flex h-7 w-5 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/60 hover:text-foreground active:cursor-grabbing"
      aria-label="Drag to reorder"
    >
      <GripVertical className="size-4" />
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      {...pendingProps(pending)}
      className={cn("relative bg-card first:rounded-t-lg last:rounded-b-lg", isDragging && "z-10 shadow-lg ring-1 ring-primary/30", pending && "[&>*]:opacity-60 [&>*]:transition-opacity")}
    >
      {children(handle)}
    </li>
  );
}

/** Text that turns into an input on click; saves on Enter or blur, Escape cancels. */
export function InlineText({ value, onSave, disabled, className, maxLength = 60, ariaLabel, pending }: { value: string; onSave: (v: string) => void; disabled?: boolean; className?: string; maxLength?: number; ariaLabel?: string; /** The rename is saving: show the new name, dimmed, with a spinner. */ pending?: boolean }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [sent, setSent] = useState<string | null>(null);
  const shown = pending && sent ? sent : value;
  if (disabled) return <span className={cn("truncate text-sm", className)}>{value}</span>;
  if (!editing) {
    return (
      <button
        type="button"
        onClick={() => { setDraft(shown); setEditing(true); }}
        {...pendingProps(pending)}
        className={cn("inline-flex min-w-0 max-w-full items-center gap-1.5 rounded px-1.5 py-0.5 text-left text-sm hover:bg-accent", pendingClass(pending), className)}
        aria-label={ariaLabel ? `Rename ${ariaLabel}` : "Rename"}
      >
        <span className="truncate">{shown}</span>
        <PendingDot show={pending} />
      </button>
    );
  }
  const commit = () => {
    setEditing(false);
    const v = draft.trim();
    if (v && v !== value) {
      setSent(v);
      onSave(v);
    }
  };
  return (
    <Input
      autoFocus
      value={draft}
      maxLength={maxLength}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        if (e.key === "Escape") setEditing(false);
      }}
      className={cn("h-7 px-1.5 text-sm", className)}
      aria-label={ariaLabel}
    />
  );
}

export function SectionTitle({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 className="text-base font-semibold tracking-tight">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function ReadOnlyNote() {
  return (
    <div className="mb-4 rounded-lg border border-dashed bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
      Only project admins can change these settings. You can view them.
    </div>
  );
}
