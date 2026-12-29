"use client";

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot } from "@/components/common/pending";
import { errorText } from "@/lib/client/action-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { StatusIcon } from "@/components/common/item-meta";
import { del, post } from "@/lib/client/api";
import type { Enum } from "@/lib/client/types";
import { CATEGORY_META, STATUS_CATEGORIES } from "../constants";
import { ColorDot } from "../pickers";
import { useInvalidateProject, useProjectMutation, useProjectSummary, type ProjectDetail, type ProjectStatus } from "../hooks";
import { InlineText, ReadOnlyNote, SectionTitle, SortableList } from "./bits";
import { CopyFromProject } from "./copy-from-project";

type Cat = Enum<"status_category">;

export function WorkflowTab({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const admin = detail.my_role === "admin";
  const invalidate = useInvalidateProject();
  const { data: sum } = useProjectSummary(p.key);
  const counts = useMemo(() => new Map((sum?.by_status ?? []).map((s) => [s.status_id, s.count])), [sum]);
  const [order, setOrder] = useState<string[] | null>(null); // optimistic order while saving
  const [deleting, setDeleting] = useState<ProjectStatus | null>(null);

  const statuses = useMemo(() => {
    if (!order) return detail.statuses;
    const byId = new Map(detail.statuses.map((s) => [s.id, s]));
    return order.map((id) => byId.get(id)).filter(Boolean) as ProjectStatus[];
  }, [detail.statuses, order]);
  const grouped = STATUS_CATEGORIES.map((c) => ({ cat: c, items: statuses.filter((s) => s.category === c) }));

  const reorder = useMutation({
    mutationFn: (ids: string[]) => post(`/projects/${p.key}/statuses/reorder`, { ids }),
    meta: { toast: { success: "Order saved", error: "Couldn't save the order" } },
    onSettled: async () => { await invalidate(p.key); setOrder(null); },
  });
  const update = useProjectMutation<{ s: ProjectStatus; patch: Record<string, unknown> }>(p.key, ({ s, patch }) => ({ method: "patch", path: `/statuses/${s.id}`, body: { version: s.version, ...patch } }));
  const create = useProjectMutation<{ name: string; category: Cat }>(p.key, (b) => ({ method: "post", path: "/statuses", body: b }), { success: (b) => `Added “${b.name}”` });

  // A row is saving when one of its fields (other than the name, which shows its own spinner) is being saved.
  const rowSaving = (id: string) => update.pendingVars.some((v) => v.s.id === id && !("name" in v.patch && Object.keys(v.patch).length === 1));
  const nameSaving = (id: string) => update.pendingVars.some((v) => v.s.id === id && "name" in v.patch);

  const reorderWithin = (cat: Cat, ids: string[]) => {
    const full = STATUS_CATEGORIES.flatMap((c) => (c === cat ? ids : statuses.filter((s) => s.category === c).map((s) => s.id)));
    setOrder(full);
    reorder.mutate(full);
  };

  return (
    <div className="space-y-6">
      {!admin ? <ReadOnlyNote /> : null}
      <SectionTitle
        title="Workflow"
        description="Statuses are the columns on your board. Each belongs to a group that decides whether a ticket counts as not started, in progress or done. Any status can move to any other."
        action={admin ? <CopyFromProject projectKey={p.key} kind="statuses" /> : undefined}
      />
      {grouped.map(({ cat, items }) => (
        <section key={cat} className="space-y-2">
          <div className="flex items-center gap-2">
            <StatusIcon category={cat} />
            <h3 className="text-sm font-semibold">{CATEGORY_META[cat].label}</h3>
            <span className="text-xs text-muted-foreground">{CATEGORY_META[cat].hint}</span>
          </div>
          {items.length ? (
            <SortableList items={items} disabled={!admin || reorder.isPending} onReorder={(ids) => reorderWithin(cat, ids)} isPending={(s) => rowSaving(s.id)}>
              {(s, handle) => (
                <div className="flex items-center gap-2 px-2 py-1.5 sm:px-3">
                  {handle}
                  <ColorDot value={s.color} disabled={!admin} onChange={(c) => update.mutate({ s, patch: { color: c } })} />
                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                    <InlineText value={s.name} disabled={!admin} ariaLabel={s.name} pending={nameSaving(s.id)} onSave={(name) => update.mutate({ s, patch: { name } })} />
                    <PendingDot show={rowSaving(s.id) || (reorder.isPending && order?.includes(s.id))} />
                  </div>
                  <span className="hidden w-16 text-right text-xs text-muted-foreground tabular-nums sm:block">
                    {counts.has(s.id) ? `${counts.get(s.id)} ticket${counts.get(s.id) === 1 ? "" : "s"}` : ""}
                  </span>
                  <WipInput key={`${s.id}-${s.version}`} status={s} disabled={!admin} onSave={(wip_limit) => update.mutate({ s, patch: { wip_limit } })} />
                  <Select value={s.category} disabled={!admin} onValueChange={(v) => update.mutate({ s, patch: { category: v } })}>
                    <SelectTrigger size="sm" className="hidden w-32 sm:flex" aria-label="Group"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {STATUS_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{CATEGORY_META[c].label}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  {admin ? (
                    <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" aria-label={`Delete ${s.name}`} disabled={detail.statuses.length <= 1} onClick={() => setDeleting(s)}>
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>
              )}
            </SortableList>
          ) : (
            <p className="rounded-lg border border-dashed px-3 py-3 text-xs text-muted-foreground">No statuses in this group.</p>
          )}
          {admin ? <AddStatus onAdd={(name) => create.mutate({ name, category: cat })} pending={create.pendingVars.some((v) => v.category === cat)} /> : null}
        </section>
      ))}
      {deleting ? (
        <DeleteStatusDialog
          status={deleting}
          statuses={detail.statuses}
          count={counts.get(deleting.id) ?? 0}
          projectKey={p.key}
          onClose={() => setDeleting(null)}
        />
      ) : null}
    </div>
  );
}

function WipInput({ status, disabled, onSave }: { status: ProjectStatus; disabled?: boolean; onSave: (v: number | null) => void }) {
  const [v, setV] = useState(status.wip_limit ? String(status.wip_limit) : "");
  const commit = () => {
    const n = v === "" ? null : Number(v);
    if (n !== null && (!Number.isInteger(n) || n < 1 || n > 999)) { setV(status.wip_limit ? String(status.wip_limit) : ""); return; }
    if (n !== status.wip_limit) onSave(n);
  };
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Input
          value={v}
          inputMode="numeric"
          placeholder="∞"
          disabled={disabled}
          onChange={(e) => setV(e.target.value.replace(/\D/g, ""))}
          onBlur={commit}
          onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
          className="h-8 w-14 text-center text-xs tabular-nums"
          aria-label="WIP limit"
        />
      </TooltipTrigger>
      <TooltipContent>WIP limit: the most tickets this column should hold (empty = no limit)</TooltipContent>
    </Tooltip>
  );
}

function AddStatus({ onAdd, pending }: { onAdd: (name: string) => void; pending: boolean }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  if (!open) {
    return (
      <PendingButton variant="ghost" size="xs" className="text-muted-foreground" pending={pending} onClick={() => setOpen(true)}>
        <Plus /> Add status
      </PendingButton>
    );
  }
  const submit = () => {
    if (name.trim()) onAdd(name.trim());
    setName("");
    setOpen(false);
  };
  return (
    <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Input autoFocus value={name} maxLength={60} placeholder="Status name" className="h-8 max-w-xs" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setOpen(false)} />
      <PendingButton size="sm" type="submit" disabled={!name.trim()} pending={pending}>Add</PendingButton>
      <Button size="sm" type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
    </form>
  );
}

function DeleteStatusDialog({ status, statuses, count, projectKey, onClose }: { status: ProjectStatus; statuses: ProjectStatus[]; count: number; projectKey: string; onClose: () => void }) {
  const others = statuses.filter((s) => s.id !== status.id);
  const preferred = others.find((s) => s.category === status.category) ?? others[0];
  const [target, setTarget] = useState(preferred?.id ?? "");
  const invalidate = useInvalidateProject();
  const m = useMutation({
    mutationFn: () => del<{ moved: number }>(`/projects/${projectKey}/statuses/${status.id}?move_to=${target}`),
    onSuccess: (r) => {
      toast.success(`Deleted “${status.name}”`, { description: r.moved ? `${r.moved} ticket${r.moved === 1 ? "" : "s"} moved.` : undefined });
      onClose();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't delete the status")),
    onSettled: () => invalidate(projectKey),
  });
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete “{status.name}”?</DialogTitle>
          <DialogDescription>
            {count > 0 ? `${count} ticket${count === 1 ? " is" : "s are"} in this status. Choose where to move ${count === 1 ? "it" : "them"}.` : "Any tickets still in this status will move to the status you choose."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Move tickets to</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              {others.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  <StatusIcon category={s.category} color={s.color} /> {s.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <PendingButton variant="destructive" disabled={!target} pending={m.isPending} onClick={() => m.mutate()}>
            Delete status
          </PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
