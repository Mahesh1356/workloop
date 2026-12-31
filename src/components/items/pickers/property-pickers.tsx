"use client";

import { ChevronDown, CircleDashed, Component, Hash, Plus, Tag, Timer, UserRound } from "lucide-react";
import { CommandGroup, CommandItem } from "@/components/ui/command";
import { PRIORITY_META, PriorityIcon, StatusIcon, TypeIcon, usePriorityName } from "@/components/common/item-meta";
import { useProjectPriorities } from "@/components/common/priorities";
import { UserAvatar } from "@/components/common/user-avatar";
import { ComponentChipList, LabelChipList, type LabelLike } from "@/components/common/chips";
import { usePeople } from "@/lib/client/hooks";
import type { PersonLite } from "@/lib/client/types";
import { cn } from "@/lib/utils";
import { useCreateLabel } from "../hooks";
import type { Priority, ProjectMeta } from "../types";
import { Picker, PropButton } from "./picker";
import type { Common } from "./picker";

/* ------------------------------------------------------------------ status */

export function StatusPicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: string | null | undefined; onChange: (id: string) => void }) {
  const cur = meta?.statuses.find((s) => s.id === value);
  const editableCell = c.variant === "cell" && !c.disabled;
  return (
    <Picker
      placeholder="Change status…"
      value={value ?? null}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => v && onChange(v as string)}
      options={(meta?.statuses ?? []).map((s) => ({ value: s.id, label: s.name, icon: <StatusIcon category={s.category} color={s.color} /> }))}
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={c.className}
          title={cur?.name ?? "Status"}
          aria-label={editableCell ? `Change status: ${cur?.name ?? "No status"}` : undefined}
          icon={cur ? <StatusIcon category={cur.category} color={cur.color} /> : <CircleDashed className="size-4 text-muted-foreground" />}
          label={cur?.name ?? "Status"}
          trailing={editableCell ? <ChevronDown aria-hidden="true" className="ml-auto size-3.5 text-muted-foreground" /> : null}
        />
      }
    />
  );
}

/* ------------------------------------------------------------------ priority */

export const PRIORITY_ORDER: Priority[] = ["urgent", "high", "medium", "low", "none"];

/** What a priority choice changes: always the level, and the project's own priority when known. */
export type PriorityChoice = { priority: Priority; priority_id?: string };

/**
 * Pick a priority. With `projectId` it offers that project's own priorities (Project
 * settings › Priorities); without it (tickets from several projects) the five standard levels.
 */
export function PriorityPicker({
  value,
  priorityId,
  projectId,
  onChange,
  ...c
}: Common & { value: Priority | null | undefined; priorityId?: string | null; projectId?: string | null; onChange: (v: PriorityChoice) => void }) {
  const p = value ?? "none";
  const own = useProjectPriorities(projectId);
  const name = usePriorityName(p, priorityId);
  const useOwn = !!own?.length;
  const current = useOwn ? (priorityId ?? own.find((o) => o.level === p)?.id ?? "") : p;
  return (
    <Picker
      placeholder="Set priority…"
      value={current}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => {
        if (!v) return;
        if (useOwn) {
          const o = own.find((x) => x.id === v);
          if (o) onChange({ priority: o.level, priority_id: o.id });
        } else onChange({ priority: v as Priority });
      }}
      options={
        useOwn
          ? own.map((o) => ({ value: o.id, label: o.name, icon: <PriorityIcon priority={o.level} id={o.id} /> }))
          : PRIORITY_ORDER.map((k) => ({ value: k, label: PRIORITY_META[k].label, icon: <PriorityIcon priority={k} /> }))
      }
      trigger={
        <PropButton variant={c.variant} pending={c.pending} className={c.className} title={name} icon={<PriorityIcon priority={p} id={priorityId} />} label={name} muted={p === "none"} />
      }
    />
  );
}

/* ------------------------------------------------------------------ assignee */

export function personName(people: PersonLite[] | undefined, id: string | null | undefined) {
  if (!id) return null;
  return people?.find((p) => p.user_id === id) ?? null;
}

export function AssigneePicker({ value, onChange, label = "Assignee", ariaLabel, ...c }: Common & { value: string | null | undefined; onChange: (id: string | null) => void; label?: string; ariaLabel?: string }) {
  const { data: people } = usePeople();
  const cur = personName(people, value);
  return (
    <Picker
      placeholder="Assign to…"
      value={value ?? null}
      align={c.align}
      disabled={c.disabled}
      clearable="No assignee"
      onChange={(v) => onChange((v as string | null) ?? null)}
      options={(people ?? []).map((p) => ({
        value: p.user_id,
        label: p.display_name,
        keywords: [p.email],
        icon: <UserAvatar user={p} size="xs" />,
      }))}
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={c.className}
          aria-label={ariaLabel}
          title={cur?.display_name ?? `No ${label.toLowerCase()}`}
          icon={cur ? <UserAvatar user={cur} size="xs" /> : <UserRound className="size-4 text-muted-foreground" />}
          label={cur?.display_name ?? (c.variant === "chip" ? label : "Unassigned")}
          muted={!cur}
        />
      }
    />
  );
}

/* ------------------------------------------------------------------ type */

export function TypePicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: string | null | undefined; onChange: (id: string) => void }) {
  const cur = meta?.types.find((t) => t.id === value);
  return (
    <Picker
      placeholder="Change type…"
      value={value ?? null}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => v && onChange(v as string)}
      options={(meta?.types ?? []).filter((t) => !t.hidden || t.id === value).map((t) => ({ value: t.id, label: t.name, icon: <TypeIcon icon={t.icon} color={t.color} /> }))}
      trigger={<PropButton variant={c.variant} pending={c.pending} className={c.className} title={cur?.name ?? "Type"} icon={<TypeIcon icon={cur?.icon} color={cur?.color} />} label={cur?.name ?? "Type"} />}
    />
  );
}

/* ------------------------------------------------------------------ labels */

export function LabelDot({ color, className }: { color: string; className?: string }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", className)} style={{ background: color }} aria-hidden />;
}

export function LabelChips({ meta, ids, max = 3, className }: { meta: ProjectMeta | undefined; ids: string[]; max?: number; className?: string }) {
  const labels = ids.map((id) => meta?.labels.find((l) => l.id === id)).filter(Boolean) as LabelLike[];
  return <LabelChipList labels={labels} max={max} className={className} />;
}

export function LabelsPicker({ meta, value, onChange, projectKey, ...c }: Common & { meta: ProjectMeta | undefined; value: string[]; onChange: (ids: string[]) => void; projectKey: string }) {
  const createLabel = useCreateLabel(projectKey);
  const canCreate = meta?.project.my_role === "admin" || meta?.project.my_role === "member";
  return (
    <Picker
      multiple
      placeholder="Labels…"
      value={value}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => onChange(v as string[])}
      options={(meta?.labels ?? []).map((l) => ({ value: l.id, label: l.name, icon: <LabelDot color={l.color} className="mx-1" /> }))}
      footer={(search, close) =>
        canCreate && search.trim() && !meta?.labels.some((l) => l.name.toLowerCase() === search.trim().toLowerCase()) ? (
          <CommandGroup forceMount>
            <CommandItem
              forceMount
              value={`__create__${search}`}
              onSelect={async () => {
                const r = await createLabel.mutateAsync(search.trim());
                onChange([...value, r.label.id]);
                close();
              }}
            >
              <Plus />
              Create label “{search.trim()}”
            </CommandItem>
          </CommandGroup>
        ) : null
      }
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={cn(c.className, value.length && c.variant === "property" && "h-auto min-h-8 py-1")}
          title="Labels"
          icon={value.length && c.variant !== "chip" ? undefined : c.variant === "cell" ? undefined : <Tag className="size-4 text-muted-foreground" />}
          label={value.length ? <LabelChips meta={meta} ids={value} max={c.variant === "property" ? 6 : 2} className="flex-wrap" /> : c.variant === "cell" ? <span className="text-muted-foreground/60" aria-label="No labels">—</span> : "Labels"}
          muted={!value.length}
        />
      }
    />
  );
}

/* ------------------------------------------------------------------ components */

export function ComponentsPicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: string[] | undefined; onChange: (ids: string[]) => void }) {
  const all = meta?.components ?? [];
  const ids = value ?? [];
  const chosen = ids.flatMap((id) => all.find((x) => x.id === id) ?? []);
  return (
    <Picker
      multiple
      placeholder="Components…"
      value={ids}
      align={c.align}
      disabled={c.disabled}
      onChange={(v) => onChange(v as string[])}
      options={all.map((x) => ({ value: x.id, label: x.name, icon: <Component className="size-4 text-muted-foreground" /> }))}
      footer={() => (all.length ? null : <p className="px-3 pb-3 text-xs text-muted-foreground">Project admins add components on the project&apos;s Components tab.</p>)}
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={cn(c.className, chosen.length && c.variant === "property" && "h-auto min-h-8 py-1")}
          title="Components"
          icon={(chosen.length && c.variant !== "chip") || c.variant === "cell" ? undefined : <Component className="size-4 text-muted-foreground" />}
          label={
            chosen.length ? (
              <ComponentChipList components={chosen} max={c.variant === "property" ? 6 : 2} className="flex-wrap" />
            ) : c.variant === "cell" ? (
              <span className="text-muted-foreground/60" aria-label="No components">—</span>
            ) : (
              "Components"
            )
          }
          muted={!chosen.length}
        />
      }
    />
  );
}

/* ------------------------------------------------------------------ points */

export function PointsPicker({ meta, value, onChange, ...c }: Common & { meta: ProjectMeta | undefined; value: number | null | undefined; onChange: (n: number | null) => void }) {
  const scale = meta?.project.point_scale?.length ? meta.project.point_scale : [1, 2, 3, 5, 8, 13];
  return (
    <Picker
      placeholder="Estimate…"
      value={value != null ? String(value) : null}
      align={c.align}
      disabled={c.disabled}
      clearable="No estimate"
      onChange={(v) => onChange(v == null ? null : Number(v))}
      options={scale.map((n) => ({ value: String(n), label: `${n} ${n === 1 ? "point" : "points"}`, icon: <Hash className="size-4 text-muted-foreground" /> }))}
      trigger={
        <PropButton
          variant={c.variant} pending={c.pending}
          className={c.className}
          title="Estimate"
          icon={<Timer className="size-4 text-muted-foreground" />}
          label={value != null ? (c.variant === "cell" || c.variant === "chip" ? `${value}` : `${value} ${value === 1 ? "point" : "points"}`) : c.variant === "cell" ? "–" : "Estimate"}
          muted={value == null}
        />
      }
    />
  );
}

