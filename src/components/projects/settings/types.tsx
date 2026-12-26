"use client";

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot } from "@/components/common/pending";
import { errorText } from "@/lib/client/action-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DynamicIcon } from "@/components/common/item-meta";
import { del, post } from "@/lib/client/api";
import { cn } from "@/lib/utils";
import { STATUS_COLORS, TYPE_ICONS } from "../constants";
import { ColorSwatches } from "../pickers";
import { useInvalidateProject, useProjectMutation, type ProjectDetail, type ProjectType } from "../hooks";
import { InlineText, ReadOnlyNote, SectionTitle, SortableList } from "./bits";
import { CopyFromProject } from "./copy-from-project";

const LEVELS = { epic: "Epic (parent of stories)", standard: "Standard", subtask: "Sub-task" } as const;

function TypeIconPicker({ icon, color, onChange, disabled }: { icon: string; color: string | null; onChange: (v: { icon?: string; color?: string }) => void; disabled?: boolean }) {
  const tile = (
    <span className="flex size-7 items-center justify-center rounded-md" style={{ background: `color-mix(in oklab, ${color ?? "#64748b"} 14%, transparent)` }}>
      <DynamicIcon name={icon} color={color} />
    </span>
  );
  if (disabled) return tile;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="rounded-md hover:ring-2 hover:ring-ring/30" aria-label="Change icon and color">{tile}</button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-3">
        <p className="mb-2 text-xs font-medium text-muted-foreground">Icon</p>
        <div className="grid grid-cols-8 gap-1">
          {TYPE_ICONS.map((i) => (
            <button key={i} type="button" onClick={() => onChange({ icon: i })} className={cn("flex size-7 items-center justify-center rounded-md hover:bg-accent", i === icon && "bg-accent ring-1 ring-primary")} aria-label={i}>
              <DynamicIcon name={i} />
            </button>
          ))}
        </div>
        <p className="mt-3 mb-2 text-xs font-medium text-muted-foreground">Color</p>
        <ColorSwatches colors={STATUS_COLORS} value={color} onChange={(c) => onChange({ color: c })} size="sm" />
      </PopoverContent>
    </Popover>
  );
}

export function TypesTab({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const admin = detail.my_role === "admin";
  const invalidate = useInvalidateProject();
  const [order, setOrder] = useState<string[] | null>(null);
  const [deleting, setDeleting] = useState<ProjectType | null>(null);
  const [newName, setNewName] = useState("");

  const types = useMemo(() => {
    if (!order) return detail.types;
    const byId = new Map(detail.types.map((t) => [t.id, t]));
    return order.map((id) => byId.get(id)).filter(Boolean) as ProjectType[];
  }, [detail.types, order]);

  const reorder = useMutation({
    mutationFn: (ids: string[]) => post(`/projects/${p.key}/types/reorder`, { ids }),
    meta: { toast: { success: "Order saved", error: "Couldn't save the order" } },
    onSettled: async () => { await invalidate(p.key); setOrder(null); },
  });
  const update = useProjectMutation<{ t: ProjectType; patch: Record<string, unknown> }>(p.key, ({ t, patch }) => ({ method: "patch", path: `/types/${t.id}`, body: { version: t.version, ...patch } }));
  const create = useProjectMutation<{ name: string }>(p.key, (b) => ({ method: "post", path: "/types", body: { ...b, icon: "square-check", color: "#64748b" } }), { success: (b) => `Added “${b.name}”` });
  const rowSaving = (id: string) => update.pendingVars.some((v) => v.t.id === id && !("name" in v.patch && Object.keys(v.patch).length === 1));
  const nameSaving = (id: string) => update.pendingVars.some((v) => v.t.id === id && "name" in v.patch);
  const hiding = (id: string) => update.pendingVars.some((v) => v.t.id === id && "hidden" in v.patch);

  return (
    <div className="space-y-4">
      {!admin ? <ReadOnlyNote /> : null}
      <SectionTitle title="Ticket types" description="Hide a type to stop new tickets using it; existing tickets keep it. Epics can hold stories and tasks; sub-tasks sit under a ticket." action={admin ? <CopyFromProject projectKey={p.key} kind="types" /> : undefined} />
      <SortableList items={types} disabled={!admin || reorder.isPending} onReorder={(ids) => { setOrder(ids); reorder.mutate(ids); }} isPending={(t) => rowSaving(t.id)}>
        {(t, handle) => (
          <div className={cn("flex items-center gap-2 px-2 py-1.5 sm:px-3", t.hidden && "opacity-60")}>
            {handle}
            <TypeIconPicker icon={t.icon} color={t.color} disabled={!admin} onChange={(v) => update.mutate({ t, patch: v })} />
            <div className="flex min-w-0 flex-1 items-center gap-1.5">
              <InlineText value={t.name} disabled={!admin} ariaLabel={t.name} pending={nameSaving(t.id)} onSave={(name) => update.mutate({ t, patch: { name } })} />
              <PendingDot show={(rowSaving(t.id) && !hiding(t.id)) || (reorder.isPending && order?.includes(t.id))} />
            </div>
            <Select value={t.level} disabled={!admin} onValueChange={(v) => update.mutate({ t, patch: { level: v } })}>
              <SelectTrigger size="sm" className="hidden w-44 sm:flex" aria-label="Level"><SelectValue /></SelectTrigger>
              <SelectContent>
                {(Object.keys(LEVELS) as (keyof typeof LEVELS)[]).map((l) => <SelectItem key={l} value={l}>{LEVELS[l]}</SelectItem>)}
              </SelectContent>
            </Select>
            {admin ? (
              <>
                <PendingButton variant="ghost" size="icon-sm" className="text-muted-foreground" pending={hiding(t.id)} aria-label={t.hidden ? "Show type" : "Hide type"} title={t.hidden ? "Hidden: click to show" : "Hide"} onClick={() => update.mutate({ t, patch: { hidden: !t.hidden } })}>
                  {t.hidden ? <EyeOff /> : <Eye />}
                </PendingButton>
                <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" aria-label={`Delete ${t.name}`} disabled={detail.types.length <= 1} onClick={() => setDeleting(t)}>
                  <Trash2 />
                </Button>
              </>
            ) : t.hidden ? <span className="text-xs text-muted-foreground">Hidden</span> : null}
          </div>
        )}
      </SortableList>
      {admin ? (
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (newName.trim()) { create.mutate({ name: newName.trim() }); setNewName(""); } }}>
          <Input value={newName} maxLength={60} onChange={(e) => setNewName(e.target.value)} placeholder="New type, e.g. Spike" className="h-8 max-w-xs" />
          <PendingButton size="sm" type="submit" disabled={!newName.trim()} pending={create.isPending}><Plus /> Add type</PendingButton>
        </form>
      ) : null}
      {deleting ? <DeleteTypeDialog type={deleting} types={detail.types} projectKey={p.key} onClose={() => setDeleting(null)} /> : null}
    </div>
  );
}

function DeleteTypeDialog({ type, types, projectKey, onClose }: { type: ProjectType; types: ProjectType[]; projectKey: string; onClose: () => void }) {
  const others = types.filter((t) => t.id !== type.id);
  const [target, setTarget] = useState((others.find((t) => t.level === type.level) ?? others[0])?.id ?? "");
  const invalidate = useInvalidateProject();
  const m = useMutation({
    mutationFn: () => del<{ moved: number }>(`/projects/${projectKey}/types/${type.id}?move_to=${target}`),
    onSuccess: (r) => {
      toast.success(`Deleted “${type.name}”`, { description: r.moved ? `${r.moved} ticket${r.moved === 1 ? "" : "s"} changed type.` : undefined });
      onClose();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't delete the type")),
    onSettled: () => invalidate(projectKey),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{type.name}”?</DialogTitle>
          <DialogDescription>Tickets of this type will change to the type you choose. To keep them as they are, hide the type instead.</DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Change tickets to</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {others.map((t) => <SelectItem key={t.id} value={t.id}><DynamicIcon name={t.icon} color={t.color} /> {t.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <PendingButton variant="destructive" disabled={!target} pending={m.isPending} onClick={() => m.mutate()}>Delete type</PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
