"use client";

import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Plus, SlidersHorizontal, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot } from "@/components/common/pending";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { DynamicIcon } from "@/components/common/item-meta";
import { post } from "@/lib/client/api";
import type { Enum } from "@/lib/client/types";
import { FIELD_KINDS, STATUS_COLORS } from "../constants";
import { useInvalidateProject, useProjectMutation, type FieldOption, type ProjectDetail, type ProjectField } from "../hooks";
import { InlineText, ReadOnlyNote, SectionTitle, SortableList } from "./bits";
import { CopyFromProject } from "./copy-from-project";

type Kind = Enum<"field_kind">;
const kindMeta = (k: string) => FIELD_KINDS.find((f) => f.value === k) ?? FIELD_KINDS[0];
const hasOptions = (k: string) => k === "select" || k === "multi_select";
const newId = () => Math.random().toString(36).slice(2, 10);

export function FieldsTab({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const admin = detail.my_role === "admin";
  const invalidate = useInvalidateProject();
  const [order, setOrder] = useState<string[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<ProjectField | null>(null);

  const fields = useMemo(() => {
    if (!order) return detail.fields;
    const byId = new Map(detail.fields.map((f) => [f.id, f]));
    return order.map((id) => byId.get(id)).filter(Boolean) as ProjectField[];
  }, [detail.fields, order]);

  const reorder = useMutation({
    mutationFn: (ids: string[]) => post(`/projects/${p.key}/fields/reorder`, { ids }),
    meta: { toast: { success: "Order saved", error: "Couldn't save the order" } },
    onSettled: async () => { await invalidate(p.key); setOrder(null); },
  });
  const update = useProjectMutation<{ f: ProjectField; patch: Record<string, unknown> }>(p.key, ({ f, patch }) => ({ method: "patch", path: `/fields/${f.id}`, body: { version: f.version, ...patch } }));
  const remove = useProjectMutation<ProjectField>(p.key, (f) => ({ method: "del", path: `/fields/${f.id}` }), { success: (f) => `Deleted “${f.name}”`, loading: (f) => `Deleting “${f.name}”…`, error: "Couldn't delete the field" });
  const rowSaving = (id: string) => remove.pendingVars.some((f) => f.id === id) || update.pendingVars.some((v) => v.f.id === id && !("name" in v.patch && Object.keys(v.patch).length === 1));
  const nameSaving = (id: string) => update.pendingVars.some((v) => v.f.id === id && "name" in v.patch);

  return (
    <div className="space-y-4">
      {!admin ? <ReadOnlyNote /> : null}
      <SectionTitle
        title="Custom fields"
        description="Extra fields shown on every ticket in this project, after the built-in ones."
        action={admin ? (
          <div className="flex items-center gap-2">
            <CopyFromProject projectKey={p.key} kind="fields" />
            {fields.length ? <Button size="sm" onClick={() => setAdding(true)}><Plus /> Add field</Button> : null}
          </div>
        ) : null}
      />
      {fields.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><SlidersHorizontal /></EmptyMedia>
            <EmptyTitle>No custom fields</EmptyTitle>
            <EmptyDescription>Track anything else you need, like customer, environment or release notes.</EmptyDescription>
          </EmptyHeader>
          {admin ? <EmptyContent><Button size="sm" onClick={() => setAdding(true)}><Plus /> Add field</Button></EmptyContent> : null}
        </Empty>
      ) : (
        <SortableList items={fields} disabled={!admin || reorder.isPending} onReorder={(ids) => { setOrder(ids); reorder.mutate(ids); }} isPending={(f) => rowSaving(f.id)}>
          {(f, handle) => (
            <div className="px-2 py-2 sm:px-3">
              <div className="flex items-center gap-2">
                {handle}
                <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground"><DynamicIcon name={kindMeta(f.kind).icon} /></span>
                <div className="flex min-w-0 flex-1 items-center gap-1.5">
                  <InlineText value={f.name} disabled={!admin} ariaLabel={f.name} pending={nameSaving(f.id)} onSave={(name) => update.mutate({ f, patch: { name } })} />
                  <PendingDot show={rowSaving(f.id) || (reorder.isPending && order?.includes(f.id))} />
                </div>
                <Badge variant="outline" className="hidden text-2xs sm:inline-flex">{kindMeta(f.kind).label}</Badge>
                {admin ? (
                  <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-destructive" aria-label={`Delete ${f.name}`} onClick={() => setDeleting(f)}>
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
              {hasOptions(f.kind) ? (
                <div className="mt-2 pl-7 sm:pl-14">
                  <OptionsEditor key={f.version} options={f.options ?? []} disabled={!admin} onChange={(options) => update.mutate({ f, patch: { options } })} />
                </div>
              ) : null}
            </div>
          )}
        </SortableList>
      )}
      {adding ? <AddFieldDialog projectKey={p.key} onClose={() => setAdding(false)} /> : null}
      <AlertDialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.name}”?</AlertDialogTitle>
            <AlertDialogDescription>The field and the values stored in it on every ticket will be deleted. This can&apos;t be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => deleting && remove.mutate(deleting)}>Delete field</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function OptionsEditor({ options, onChange, disabled }: { options: FieldOption[]; onChange: (o: FieldOption[]) => void; disabled?: boolean }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const label = draft.trim();
    if (!label) return;
    onChange([...options, { id: newId(), label, color: STATUS_COLORS[options.length % STATUS_COLORS.length] }]);
    setDraft("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {options.map((o) => (
        <span key={o.id} className="inline-flex h-6 items-center gap-1.5 rounded-full border bg-background pr-1 pl-2 text-xs">
          <span className="size-2 rounded-full" style={{ background: o.color ?? "#94a3b8" }} />
          {o.label}
          {!disabled && options.length > 1 ? (
            <button type="button" className="rounded-full p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label={`Remove ${o.label}`} onClick={() => onChange(options.filter((x) => x.id !== o.id))}>
              <X className="size-3" />
            </button>
          ) : null}
        </span>
      ))}
      {!disabled ? (
        <Input
          value={draft}
          maxLength={60}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          onBlur={add}
          placeholder="Add option…"
          aria-label="Add option"
          className="h-6 w-32 rounded-full px-2.5 text-xs"
        />
      ) : null}
    </div>
  );
}

function AddFieldDialog({ projectKey, onClose }: { projectKey: string; onClose: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Kind>("text");
  const [options, setOptions] = useState<FieldOption[]>([]);
  const create = useProjectMutation<void>(projectKey, () => ({ method: "post", path: "/fields", body: { name: name.trim(), kind, options: hasOptions(kind) ? options : [] } }), { success: `Added field “${name.trim()}”` });
  const valid = name.trim() && (!hasOptions(kind) || options.length > 0);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => { e.preventDefault(); if (valid) create.mutate(undefined, { onSuccess: onClose }); }} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Add custom field</DialogTitle>
            <DialogDescription>It appears on every ticket in this project.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="cf-name">Name</Label>
            <Input id="cf-name" autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Customer" />
          </div>
          <div className="space-y-1.5">
            <Label>Type</Label>
            <Select value={kind} onValueChange={(v) => setKind(v as Kind)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {FIELD_KINDS.map((k) => (
                  <SelectItem key={k.value} value={k.value}><DynamicIcon name={k.icon} /> {k.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">The type can&apos;t be changed later.</p>
          </div>
          {hasOptions(kind) ? (
            <div className="space-y-1.5">
              <Label>Options</Label>
              <div className="rounded-lg border p-2"><OptionsEditor options={options} onChange={setOptions} /></div>
              {!options.length ? <p className="text-xs text-muted-foreground">Type an option and press Enter.</p> : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <PendingButton type="submit" disabled={!valid} pending={create.isPending}>Add field</PendingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
