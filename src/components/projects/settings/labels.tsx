"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Copy, Plus, Search, Tag, Trash2 } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProjectIcon } from "@/components/common/item-meta";
import { useProjects } from "@/lib/client/hooks";
import { post } from "@/lib/client/api";
import { Input } from "@/components/ui/input";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { STATUS_COLORS } from "../constants";
import { ColorDot, ColorSwatches } from "../pickers";
import { cn } from "@/lib/utils";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { canEdit, useInvalidateProject, useProjectMutation, type ProjectDetail, type ProjectLabel } from "../hooks";
import { InlineText, SectionTitle } from "./bits";

export function LabelsTab({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const editable = canEdit(detail.my_role);
  const [name, setName] = useState("");
  const [color, setColor] = useState<string>(STATUS_COLORS[2]);
  const [q, setQ] = useState("");
  const create = useProjectMutation<{ name: string; color: string }>(p.key, (b) => ({ method: "post", path: "/labels", body: b }), { success: (b) => `Added label “${b.name}”` });
  const update = useProjectMutation<{ l: ProjectLabel; patch: Record<string, unknown> }>(p.key, ({ l, patch }) => ({ method: "patch", path: `/labels/${l.id}`, body: { version: l.version, ...patch } }));
  const remove = useProjectMutation<ProjectLabel>(p.key, (l) => ({ method: "del", path: `/labels/${l.id}` }), { success: (l) => `Deleted “${l.name}”` });
  const deletingLabel = (id: string) => remove.pendingVars.some((l) => l.id === id);
  const colorSaving = (id: string) => update.pendingVars.some((v) => v.l.id === id && "color" in v.patch);
  const nameSaving = (id: string) => update.pendingVars.some((v) => v.l.id === id && "name" in v.patch);
  const labels = detail.labels.filter((l) => !q || l.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <SectionTitle title="Labels" description="Tag tickets across types and statuses. Project members can add and edit labels." action={editable ? <CopyLabels projectKey={p.key} /> : undefined} />
      {editable ? (
        <form
          className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            create.mutate({ name: name.trim(), color }, { onSuccess: () => setName("") });
          }}
        >
          <Input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} placeholder="New label" className="h-8 sm:max-w-56" />
          <ColorSwatches colors={STATUS_COLORS} value={color} onChange={setColor} size="sm" />
          <PendingButton size="sm" type="submit" disabled={!name.trim()} pending={create.isPending} className="sm:ml-auto"><Plus /> Add label</PendingButton>
        </form>
      ) : null}
      {detail.labels.length > 8 ? (
        <div className="relative max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter labels" className="h-8 pl-8" />
        </div>
      ) : null}
      {detail.labels.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Tag /></EmptyMedia>
            <EmptyTitle>No labels yet</EmptyTitle>
            <EmptyDescription>Labels like “frontend” or “customer” make tickets easy to filter.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {labels.map((l) => (
            <li key={l.id} {...pendingProps(deletingLabel(l.id) || colorSaving(l.id))} className={cn("flex items-center gap-2 rounded-lg border bg-card px-2 py-1.5", pendingClass(deletingLabel(l.id)))}>
              <ColorDot value={l.color} disabled={!editable} onChange={(c) => update.mutate({ l, patch: { color: c } })} />
              <div className="flex min-w-0 flex-1 items-center gap-1.5">
                <InlineText value={l.name} maxLength={40} disabled={!editable} ariaLabel={l.name} pending={nameSaving(l.id)} onSave={(n) => update.mutate({ l, patch: { name: n } })} />
                <PendingDot show={colorSaving(l.id)} />
              </div>
              {editable ? (
                <PendingButton variant="ghost" size="icon-xs" className="text-muted-foreground hover:text-destructive" pending={deletingLabel(l.id)} aria-label={`Delete ${l.name}`} onClick={() => remove.mutate(l)}>
                  <Trash2 />
                </PendingButton>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Copy every label of another project into this one; names this project already has are skipped. */
function CopyLabels({ projectKey }: { projectKey: string }) {
  const { data: projects } = useProjects();
  const invalidate = useInvalidateProject();
  const others = (projects ?? []).filter((x) => x.key !== projectKey && !x.archived_at);
  const copy = useMutation({
    mutationFn: (from: string) => post<{ copied: number }>(`/projects/${projectKey}/labels/copy`, { from }),
    meta: {
      toast: {
        loading: "Copying labels…",
        success: (r: { copied: number }) => (r.copied ? `Copied ${r.copied} label${r.copied === 1 ? "" : "s"}` : "This project already has all of those labels"),
        error: "Couldn't copy the labels",
      },
    },
    onSettled: () => invalidate(projectKey),
  });
  if (!others.length) return null;
  return (
    <Select value="" onValueChange={(v) => v && copy.mutate(v)} disabled={copy.isPending}>
      <SelectTrigger size="sm" className="w-auto gap-1.5" aria-label="Copy labels from another project">
        <Copy className="size-3.5" /> <SelectValue placeholder="Copy from project" />
      </SelectTrigger>
      <SelectContent align="end">
        {others.map((x) => (
          <SelectItem key={x.key} value={x.key}><ProjectIcon project={x} className="size-4 text-[8px]" /> {x.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
