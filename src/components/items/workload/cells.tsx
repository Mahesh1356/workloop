"use client";

import { useState, type ReactNode } from "react";
import { Plane, Trash2 } from "lucide-react";
import { ItemKey } from "@/components/common/chips";
import { TypeIcon } from "@/components/common/item-meta";
import { PendingButton } from "@/components/common/pending-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { useWorkloadMutations, type CapacityRow, type TimeOff } from "../hooks";
import type { ItemRow, ProjectMeta } from "../types";
import { Progress } from "@/components/ui/progress";
import { fmt, fmtNum, toDay, unitLabel } from "./model";
import type { Column, WorkloadUnit } from "./model";

export function fmtRange(t: Pick<TimeOff, "starts_on" | "ends_on">) {
  const a = toDay(t.starts_on);
  const b = toDay(t.ends_on);
  return a === b ? fmt(a) : `${fmt(a)} – ${fmt(b)}`;
}

export function CellHeader({
  load,
  cap,
  unit,
  tone,
  canCap,
  column,
  rows,
  onSave,
  pending,
}: {
  load: number;
  cap: { cap: number | null; base: number | null; away: number; days: number; override: boolean } | null;
  unit: WorkloadUnit;
  tone: "none" | "ok" | "near" | "over";
  canCap: boolean;
  column: Column;
  rows: CapacityRow[];
  onSave: (v: { points: number | null; hours: number | null }, sprintOnly: boolean) => void;
  pending: boolean;
}) {
  const u = unitLabel[unit];
  const pct = cap?.cap ? Math.min(load / cap.cap, 1) : 0;
  const text = (
    <span className="tabular-nums">
      <span className="font-semibold text-foreground">{fmtNum(load)}</span>
      {cap?.cap != null ? <span> / {fmtNum(cap.cap)}</span> : null} {unit === "tickets" ? (load === 1 ? u.one : u.many) : u.short}
    </span>
  );
  const meter =
    cap?.cap != null ? (
      <Progress value={Math.min(100, Math.round(pct * 100))} color={tone === "over" ? "var(--tone-red)" : tone === "near" ? "var(--tone-yellow)" : "var(--tone-green)"} />
    ) : null;
  const status = tone === "over" ? <span className="font-medium text-destructive">Over by {fmtNum(load - (cap?.cap ?? 0))}</span> : tone === "near" ? <span className="font-medium text-warning">Nearly full</span> : null;
  if (column.kind === "backlog" || column.kind === "nodate") return <div className="text-xs text-muted-foreground">{text}</div>;
  const head = (
    <div className="space-y-1 text-left text-xs text-muted-foreground">
      <div className="flex items-center justify-between gap-2">
        {text}
        {status}
      </div>
      {meter}
      {cap && cap.away > 0 ? (
        <div className="flex items-center gap-1"><Plane className="size-3" /> Away {cap.away} {cap.away === 1 ? "day" : "days"}{cap.base != null && unit !== "tickets" ? `, capacity ${fmtNum(cap.base)} → ${fmtNum(cap.cap ?? 0)}` : ""}</div>
      ) : null}
      {canCap && cap?.base == null ? <div className="text-2xs opacity-70">No capacity set</div> : null}
    </div>
  );
  if (!canCap) return head;
  return (
    <CapacityPopover column={column} rows={rows} onSave={onSave} pending={pending}>
      <button type="button" className="-m-1 rounded p-1 hover:bg-accent/60" aria-label="Set capacity">{head}</button>
    </CapacityPopover>
  );
}

export function CapacityPopover({ column, rows, onSave, pending, children }: { column: Column; rows: CapacityRow[]; onSave: (v: { points: number | null; hours: number | null }, sprintOnly: boolean) => void; pending: boolean; children: ReactNode }) {
  const def = rows.find((r) => !r.sprint_id);
  const own = column.sprintId ? rows.find((r) => r.sprint_id === column.sprintId) : undefined;
  const [open, setOpen] = useState(false);
  const [sprintOnly, setSprintOnly] = useState(!!own);
  const start = (sprintOnly ? own : def) ?? def;
  const [points, setPoints] = useState(start?.points != null ? String(start.points) : "");
  const [hours, setHours] = useState(start?.hours != null ? String(start.hours) : "");
  const num = (s: string) => (s.trim() === "" ? null : Math.max(0, Number(s)));
  const every = column.kind === "sprint" ? "every sprint" : "every week";
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          const r = own ?? def;
          setSprintOnly(!!own);
          setPoints(r?.points != null ? String(r.points) : "");
          setHours(r?.hours != null ? String(r.hours) : "");
        }
      }}
    >
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3 p-3">
        <div className="text-sm font-semibold">Capacity</div>
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="cap-points" className="text-xs">Story points</Label>
            <Input id="cap-points" inputMode="decimal" value={points} onChange={(e) => setPoints(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 20" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cap-hours" className="text-xs">Hours</Label>
            <Input id="cap-hours" inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value.replace(/[^\d.]/g, ""))} placeholder="e.g. 60" />
          </div>
        </div>
        {column.kind === "sprint" ? (
          <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
            <span>
              Only for {column.label}
              <span className="block text-xs text-muted-foreground">Off: their usual capacity for {every}</span>
            </span>
            <Switch checked={sprintOnly} onCheckedChange={setSprintOnly} />
          </label>
        ) : (
          <p className="text-xs text-muted-foreground">Projects without sprints use the same capacity {every}.</p>
        )}
        <p className="text-xs text-muted-foreground">Time off lowers it for the days they&apos;re away.</p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
          <PendingButton
            size="sm"
            pending={pending}
            onClick={() => {
              onSave({ points: num(points), hours: num(hours) }, sprintOnly && column.kind === "sprint");
              setOpen(false);
            }}
          >
            Save
          </PendingButton>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function Chip({ it, meta, unit, canDrag, onOpen }: { it: ItemRow; meta: ProjectMeta | undefined; unit: WorkloadUnit; canDrag: boolean; onOpen: () => void }) {
  const type = meta?.types.find((t) => t.id === it.type_id);
  const v = unit === "points" ? it.story_points : unit === "hours" ? it.estimate_hours : null;
  const done = it.status_category === "done";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          draggable={canDrag}
          onDragStart={(e) => {
            e.dataTransfer.setData("text/workloop-item", it.id);
            e.dataTransfer.effectAllowed = "move";
          }}
          onClick={onOpen}
          className={cn("flex w-full items-center gap-1.5 rounded-md border bg-background px-1.5 py-1 text-left text-xs shadow-xs hover:border-foreground/30", canDrag && "cursor-grab active:cursor-grabbing", done && "opacity-60")}
          data-chip={it.key}
        >
          <TypeIcon icon={type?.icon} color={type?.color} className="size-3.5" />
          <ItemKey done={done}>{it.key}</ItemKey>
          <span className="min-w-0 flex-1 truncate">{it.title}</span>
          {unit !== "tickets" ? <span className={cn("shrink-0 rounded bg-muted px-1 tabular-nums", v == null && "text-muted-foreground")}>{v == null ? "–" : `${fmtNum(Number(v))}${unit === "hours" ? "h" : ""}`}</span> : null}
        </button>
      </TooltipTrigger>
      <TooltipContent>{it.title}{unit !== "tickets" && v == null ? ` · no ${unit === "points" ? "points" : "hours"} estimate` : ""}</TooltipContent>
    </Tooltip>
  );
}

export function TimeOffDialog({
  userId,
  name,
  isMe,
  entries,
  onClose,
  mut,
}: {
  userId: string | null;
  name: string;
  isMe: boolean;
  entries: TimeOff[];
  onClose: () => void;
  mut: ReturnType<typeof useWorkloadMutations>;
}) {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const ok = from && to && to >= from;
  return (
    <Dialog open={!!userId} onOpenChange={(o) => !o && (onClose(), setFrom(""), setTo(""), setNote(""))}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isMe ? "Your time off" : `Time off for ${name}`}</DialogTitle>
          <DialogDescription>Days away, like leave, a holiday or sick days. Capacity drops for those days in every project.</DialogDescription>
        </DialogHeader>
        {entries.length ? (
          <ul className="divide-y rounded-md border text-sm">
            {entries.map((t) => (
              <li key={t.id} className="flex items-center gap-2 px-3 py-2">
                <Plane className="size-4 text-muted-foreground" />
                <span className="flex-1">
                  {fmtRange(t)}
                  {t.note ? <span className="text-muted-foreground"> · {t.note}</span> : null}
                </span>
                <PendingButton variant="ghost" size="icon-sm" aria-label={`Remove time off ${fmtRange(t)}`} pending={mut.removeTimeOff.isPending && mut.removeTimeOff.variables === t.id} onClick={() => mut.removeTimeOff.mutate(t.id)}><Trash2 /></PendingButton>
              </li>
            ))}
          </ul>
        ) : null}
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ok || !userId) return;
            mut.addTimeOff.mutate({ user_id: userId, starts_on: from, ends_on: to, note: note.trim() || null }, { onSuccess: () => (setFrom(""), setTo(""), setNote("")) });
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="to-from">Away from</Label>
              <Input id="to-from" type="date" value={from} onChange={(e) => (setFrom(e.target.value), !to && setTo(e.target.value))} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="to-to">Until</Label>
              <Input id="to-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
            </div>
          </div>
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional), like Holiday" maxLength={200} aria-label="Note" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Done</Button>
            <PendingButton type="submit" disabled={!ok} pending={mut.addTimeOff.isPending}>Add time off</PendingButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
