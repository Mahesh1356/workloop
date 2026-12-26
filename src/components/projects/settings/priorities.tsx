"use client";

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot } from "@/components/common/pending";
import { DynamicIcon, PRIORITY_META, PriorityIcon } from "@/components/common/item-meta";
import { errorText } from "@/lib/client/action-toast";
import { del, post } from "@/lib/client/api";
import type { Enum } from "@/lib/client/types";
import { cn } from "@/lib/utils";
import { PRIORITY_ICONS, STATUS_COLORS } from "../constants";
import { ColorSwatches } from "../pickers";
import { useInvalidateProject, useProjectMutation, type ProjectDetail, type ProjectPriority } from "../hooks";
import { InlineText, ReadOnlyNote, SectionTitle, SortableList } from "./bits";
import { CopyFromProject } from "./copy-from-project";

type Level = Enum<"priority">;
const LEVELS: Level[] = ["urgent", "high", "medium", "low", "none"];

/** Icon tile that opens the icon and colour choices. */
function PriorityLookPicker({ icon, color, onChange, disabled }: { icon: string; color: string; onChange: (v: { icon?: string; color?: string }) => void; disabled?: boolean }) {
  const tile = (
    <span className="flex size-7 items-center justify-center rounded-md" style={{ background: `color-mix(in oklab, ${color} 14%, transparent)` }}>
      <DynamicIcon name={icon} color={color} />
    </span>
  );
  if (disabled) return tile;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="rounded-md hover:ring-2 hover:ring-ring/30" aria-label="Change icon and colour">{tile}</button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-3">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Icon</p>
        <div className="grid grid-cols-8 gap-1">
          {PRIORITY_ICONS.map((i) => (
            <button key={i} type="button" onClick={() => onChange({ icon: i })} className={cn("flex size-7 items-center justify-center rounded-md hover:bg-accent", i === icon && "bg-accent ring-1 ring-primary")} aria-label={i}>
              <DynamicIcon name={i} color={i === icon ? color : undefined} />
            </button>
          ))}
        </div>
        <p className="mt-3 mb-2 text-xs font-medium text-muted-foreground">Colour</p>
        <ColorSwatches colors={STATUS_COLORS} value={color} onChange={(c) => onChange({ color: c })} size="sm" />
      </PopoverContent>
    </Popover>
  );
}

function LevelSelect({ value, onChange, className }: { value: Level; onChange: (v: Level) => void; className?: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Level)}>
      <SelectTrigger size="sm" className={className} aria-label="Counts as"><SelectValue /></SelectTrigger>
      <SelectContent>
        {LEVELS.map((l) => (
          <SelectItem key={l} value={l}><PriorityIcon priority={l} /> Counts as {PRIORITY_META[l].label}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function PrioritiesTab({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const admin = detail.my_role === "admin";
  const invalidate = useInvalidateProject();
  const refresh = () => invalidate(p.key);
  const [order, setOrder] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState<ProjectPriority | null>(null);
  const [newName, setNewName] = useState("");
  const [newLevel, setNewLevel] = useState<Level>("medium");
  const list = useMemo(() => detail.priorities ?? [], [detail.priorities]);

  const priorities = useMemo(() => {
    if (!order) return list;
    const byId = new Map(list.map((x) => [x.id, x]));
    return order.map((id) => byId.get(id)).filter(Boolean) as ProjectPriority[];
  }, [list, order]);

  const reorder = useMutation({
    mutationFn: (ids: string[]) => post(`/projects/${p.key}/priorities/reorder`, { ids }),
    meta: { toast: { success: "Order saved", error: "Couldn't save the order" } },
    onSettled: async () => { await refresh(); setOrder(null); },
  });
  const update = useProjectMutation<{ x: ProjectPriority; patch: Record<string, unknown> }>(
    p.key,
    ({ x, patch }) => ({ method: "patch", path: `/priorities/${x.id}`, body: { version: x.version, ...patch } }),
  );
  const create = useProjectMutation<{ name: string; level: Level }>(
    p.key,
    (b) => ({ method: "post", path: "/priorities", body: { ...b, icon: "signal-medium", color: "#64748b" } }),
    { success: (b) => `Added “${b.name}”` },
  );
  const rowSaving = (id: string) => update.pendingVars.some((v) => v.x.id === id && !("name" in v.patch));
  const nameSaving = (id: string) => update.pendingVars.some((v) => v.x.id === id && "name" in v.patch);

  return (
    <div className="space-y-4">
      {!admin ? <ReadOnlyNote /> : null}
      <SectionTitle
        title="Priorities"
        description="Name them the way your team talks, pick an icon and colour, and drag to set the order. Each one counts as a standard level, so My work, dashboards and sorting across projects still line up."
        action={admin ? <CopyFromProject projectKey={p.key} kind="priorities" /> : undefined}
      />
      <SortableList items={priorities} disabled={!admin || reorder.isPending} onReorder={(ids) => { setOrder(ids); reorder.mutate(ids); }} isPending={(x) => rowSaving(x.id)}>
        {(x, handle) => (
          <div className="flex items-center gap-2 px-2 py-1.5 sm:px-3">
            {handle}
            <PriorityLookPicker icon={x.icon} color={x.color} disabled={!admin} onChange={(v) => update.mutate({ x, patch: v })} />
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <InlineText value={x.name} maxLength={40} disabled={!admin} ariaLabel={x.name} pending={nameSaving(x.id)} onSave={(name) => update.mutate({ x, patch: { name } })} />
              <PendingDot show={rowSaving(x.id) || (reorder.isPending && order?.includes(x.id))} />
            </div>
            <span className="hidden items-center gap-1.5 text-xs text-muted-foreground sm:inline-flex" title="Fixed once created">
              <PriorityIcon priority={x.level} className="size-3.5" /> Counts as {PRIORITY_META[x.level].label}
            </span>
            {admin ? (
              <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" aria-label={`Delete ${x.name}`} disabled={list.length <= 1} onClick={() => setDeleting(x)}>
                <Trash2 />
              </Button>
            ) : null}
          </div>
        )}
      </SortableList>
      {admin ? (
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-center"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            create.mutate({ name: newName.trim(), level: newLevel }, { onSuccess: () => setNewName("") });
          }}
        >
          <Input value={newName} maxLength={40} onChange={(e) => setNewName(e.target.value)} placeholder="New priority, e.g. P0 Blocker" className="h-8 sm:max-w-xs" aria-label="New priority name" />
          <LevelSelect value={newLevel} onChange={setNewLevel} className="w-full sm:w-52" />
          <PendingButton size="sm" type="submit" disabled={!newName.trim()} pending={create.isPending}><Plus /> Add priority</PendingButton>
        </form>
      ) : null}
      {deleting ? <DeletePriorityDialog priority={deleting} priorities={list} projectKey={p.key} onClose={() => setDeleting(null)} onDone={refresh} /> : null}
    </div>
  );
}

function DeletePriorityDialog({ priority, priorities, projectKey, onClose, onDone }: { priority: ProjectPriority; priorities: ProjectPriority[]; projectKey: string; onClose: () => void; onDone: () => unknown }) {
  const others = priorities.filter((x) => x.id !== priority.id);
  const [target, setTarget] = useState((others.find((x) => x.level === priority.level) ?? others[0])?.id ?? "");
  const m = useMutation({
    mutationFn: () => del<{ moved: number }>(`/projects/${projectKey}/priorities/${priority.id}?move_to=${target}`),
    onSuccess: (r) => {
      toast.success(`Deleted “${priority.name}”`, { description: r.moved ? `${r.moved} ticket${r.moved === 1 ? "" : "s"} moved to the priority you chose.` : undefined });
      onClose();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't delete the priority")),
    onSettled: () => onDone(),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{priority.name}”?</DialogTitle>
          <DialogDescription>Tickets with this priority move to the priority you choose.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Move tickets to</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {others.map((x) => <SelectItem key={x.id} value={x.id}><DynamicIcon name={x.icon} color={x.color} /> {x.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <PendingButton variant="destructive" disabled={!target} pending={m.isPending} onClick={() => m.mutate()}>Delete priority</PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
