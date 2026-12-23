"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { startActionToast } from "@/lib/client/action-toast";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { CalendarDays, Flag, MoreHorizontal, Pencil, Plus, Trash2, TriangleAlert, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ViewHeader } from "@/components/common/page";
import { Badge } from "@/components/ui/badge";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { PriorityIcon, StatusIcon } from "@/components/common/item-meta";
import { useItemSheet } from "@/components/items/item-sheet";
import { formatPlainDate, isOverdue } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { PointsChip } from "./card";
import { errorText, useDeleteMilestone, useMilestone, useMilestones, useSaveMilestone } from "./hooks";
import { canEdit, type Card, type MilestoneRow } from "./types";
import { dateToPlain, dayDiff, localToday, pct, plainToDate } from "./utils";

const STATE_META: Record<MilestoneRow["state"], { label: string; className: string }> = {
  open: { label: "Open", className: "border-primary/30 text-primary" },
  done: { label: "Done", className: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" },
  cancelled: { label: "Cancelled", className: "text-muted-foreground line-through" },
};

function TargetDate({ m }: { m: Pick<MilestoneRow, "target_date" | "state"> }) {
  if (!m.target_date) return <span className="text-muted-foreground">No date</span>;
  const late = isOverdue(m.target_date, m.state !== "open") && m.target_date < localToday();
  const days = dayDiff(localToday(), m.target_date);
  return (
    <span className={cn("inline-flex items-center gap-1.5 whitespace-nowrap", late ? "font-medium text-red-600 dark:text-red-400" : "text-foreground/80")}>
      <CalendarDays className="size-3.5" />
      {formatPlainDate(m.target_date, { month: "short", day: "numeric", year: "numeric" })}
      {m.state === "open" ? (
        <span className={cn("text-xs", late ? "" : "text-muted-foreground")}>
          {late ? `${-days}d late` : days === 0 ? "today" : days <= 30 ? `in ${days}d` : ""}
        </span>
      ) : null}
    </span>
  );
}

function ProgressCell({ m }: { m: Pick<MilestoneRow, "done" | "total" | "points_done" | "points_total"> }) {
  const p = pct(m.done, m.total);
  return (
    <div className="flex min-w-36 flex-col gap-1">
      <div className="flex items-center justify-between text-xs tabular-nums">
        <span className="font-medium">{p}%</span>
        <span className="text-muted-foreground">{m.done}/{m.total} · {m.points_done}/{m.points_total} pts</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn("h-full rounded-full transition-all", p === 100 ? "bg-emerald-500" : "bg-primary")} style={{ width: `${p}%` }} />
      </div>
    </div>
  );
}

export function MilestonesView({ projectKey }: { projectKey: string }) {
  const q = useMilestones(projectKey);
  const [edit, setEdit] = useState<MilestoneRow | "new" | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<MilestoneRow | null>(null);
  const remove = useDeleteMilestone(projectKey);
  const isRemoving = (id: string) => remove.isPending && remove.variables === id;
  const data = q.data;
  const editable = canEdit(data?.project.my_role);

  if (q.isLoading && !data) {
    return (
      <div className="mx-auto w-full max-w-6xl space-y-3 px-3 py-4 md:px-6">
        <Skeleton className="h-7 w-40" />
        {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-14 w-full rounded-lg" />)}
      </div>
    );
  }
  if (q.error && !data) {
    return (
      <Empty className="m-6 border">
        <EmptyHeader>
          <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
          <EmptyTitle>Couldn&apos;t load milestones</EmptyTitle>
          <EmptyDescription>{errorText(q.error)}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button variant="outline" onClick={() => q.refetch()}>Try again</Button></EmptyContent>
      </Empty>
    );
  }
  if (!data) return null;
  const rows = data.milestones;
  const open = rows.filter((m) => m.state === "open").length;

  const menu = (m: MilestoneRow) =>
    editable ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-xs" variant="ghost" aria-label={`${m.name} actions`} onClick={(e) => e.stopPropagation()}><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
          <DropdownMenuItem onSelect={() => setEdit(m)}><Pencil className="size-3.5" /> Edit</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(m)}><Trash2 className="size-3.5" /> Move to trash</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <ViewHeader
        icon={Flag}
        title="Milestones"
        meta={<span>{open} open · {rows.length - open} closed</span>}
        actions={editable ? <Button size="sm" className="h-8" onClick={() => setEdit("new")}><Plus className="size-3.5" /> New milestone</Button> : null}
      />

      {!rows.length ? (
        <Empty className="m-4 border md:m-6">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Flag /></EmptyMedia>
            <EmptyTitle>No milestones yet</EmptyTitle>
            <EmptyDescription>Milestones group epics and tickets under a target date, like a beta or a launch, so everyone can see if it&apos;s on track.</EmptyDescription>
          </EmptyHeader>
          {editable ? <EmptyContent><Button onClick={() => setEdit("new")}><Plus className="size-4" /> Create a milestone</Button></EmptyContent> : null}
        </Empty>
      ) : (
        <div className="mx-auto w-full max-w-6xl px-3 py-4 md:px-6">
          {/* Desktop table */}
          <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b bg-muted/30 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Milestone</th>
                  <th className="px-3 py-2 font-medium">Target date</th>
                  <th className="px-3 py-2 font-medium">State</th>
                  <th className="px-3 py-2 font-medium">Progress</th>
                  <th className="px-3 py-2 font-medium">Epics</th>
                  <th className="w-10" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((m) => (
                  <tr key={m.id} {...pendingProps(isRemoving(m.id))} className={cn("cursor-pointer transition-colors hover:bg-accent/40", pendingClass(isRemoving(m.id)))} onClick={() => setOpenId(m.id)}>
                    <td className="max-w-72 px-4 py-3">
                      <button type="button" className="flex items-center gap-2 text-left font-medium outline-none focus-visible:underline" onClick={(e) => { e.stopPropagation(); setOpenId(m.id); }}>
                        <Flag className={cn("size-3.5 shrink-0", m.state === "done" ? "text-emerald-500" : "text-primary")} />
                        <span className="truncate">{m.name}</span>
                      </button>
                      {m.description ? <p className="mt-0.5 truncate pl-5.5 text-xs text-muted-foreground">{m.description}</p> : null}
                    </td>
                    <td className="px-3 py-3"><TargetDate m={m} /></td>
                    <td className="px-3 py-3"><Badge variant="outline" className={cn("h-5 px-1.5 text-[11px]", STATE_META[m.state].className)}>{STATE_META[m.state].label}</Badge></td>
                    <td className="px-3 py-3"><ProgressCell m={m} /></td>
                    <td className="max-w-56 px-3 py-3"><EpicChips epics={m.epics} /></td>
                    <td className="px-2 py-3 text-right">{menu(m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {/* Mobile cards */}
          <ul className="flex flex-col gap-2 md:hidden">
            {rows.map((m) => (
              <li key={m.id} {...pendingProps(isRemoving(m.id))} className={pendingClass(isRemoving(m.id))}>
                <div role="button" tabIndex={0} onClick={() => setOpenId(m.id)} onKeyDown={(e) => e.key === "Enter" && setOpenId(m.id)} className="flex flex-col gap-2.5 rounded-xl border bg-card p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/60">
                  <div className="flex items-center gap-2">
                    <Flag className={cn("size-4 shrink-0", m.state === "done" ? "text-emerald-500" : "text-primary")} />
                    <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                    <Badge variant="outline" className={cn("h-5 px-1.5 text-[11px]", STATE_META[m.state].className)}>{STATE_META[m.state].label}</Badge>
                    {menu(m)}
                  </div>
                  <div className="text-xs"><TargetDate m={m} /></div>
                  <ProgressCell m={m} />
                  {m.epics.length ? <EpicChips epics={m.epics} /> : null}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <MilestoneDialog projectKey={projectKey} milestone={edit === "new" ? null : edit} open={edit !== null} onOpenChange={(o) => !o && setEdit(null)} />
      <MilestoneSheet projectKey={projectKey} id={openId} onClose={() => setOpenId(null)} onEdit={(m) => setEdit(m)} editable={editable} />
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move {deleting?.name} to trash?</AlertDialogTitle>
            <AlertDialogDescription>Tickets stay as they are. An admin can restore the milestone from the trash within 30 days.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => {
                const m = deleting;
                if (!m) return;
                const t = startActionToast(`Moving ${m.name} to trash…`);
                remove.mutate(m.id, {
                  onSuccess: () => t.success(`${m.name} moved to trash`),
                  onError: (e) => t.fail(`Couldn't delete the milestone: ${errorText(e)}`),
                });
              }}
            >
              Move to trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function EpicChips({ epics }: { epics: MilestoneRow["epics"] }) {
  if (!epics.length) return <span className="text-xs text-muted-foreground">—</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {epics.slice(0, 3).map((e) => (
        <span key={e.id} className="inline-flex max-w-40 items-center gap-1 rounded-md border bg-violet-500/5 px-1.5 py-0.5 text-[11px]" title={`${e.key} ${e.title}`}>
          <Zap className="size-3 shrink-0 text-violet-500" />
          <span className="truncate">{e.title}</span>
        </span>
      ))}
      {epics.length > 3 ? <span className="text-[11px] text-muted-foreground">+{epics.length - 3}</span> : null}
    </span>
  );
}

function MilestoneDialog({ projectKey, milestone, open, onOpenChange }: { projectKey: string; milestone: MilestoneRow | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open ? <MilestoneForm key={milestone?.id ?? "new"} projectKey={projectKey} milestone={milestone} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function MilestoneForm({ projectKey, milestone, onDone }: { projectKey: string; milestone: MilestoneRow | null; onDone: () => void }) {
  const save = useSaveMilestone(projectKey);
  const [name, setName] = useState(milestone?.name ?? "");
  const [description, setDescription] = useState(milestone?.description ?? "");
  const [target, setTarget] = useState<string | null>(milestone?.target_date ?? null);
  const [state, setState] = useState<MilestoneRow["state"]>(milestone?.state ?? "open");
  const [pickOpen, setPickOpen] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return toast.error("Enter a name");
    try {
      await save.mutateAsync({
        ...(milestone ? { id: milestone.id, version: milestone.version } : {}),
        name: name.trim(),
        description: description.trim() || null,
        target_date: target,
        state,
      });
      toast.success(milestone ? "Milestone saved" : "Milestone created");
      onDone();
    } catch (err) {
      toast.error("Couldn't save the milestone", { description: errorText(err) });
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{milestone ? "Edit milestone" : "New milestone"}</DialogTitle>
        <DialogDescription>Link epics and tickets to it from the ticket&apos;s Milestone field.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="ms-name">Name</Label>
        <Input id="ms-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Public beta" maxLength={120} autoFocus />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="ms-desc">Description</Label>
        <Textarea id="ms-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does done look like?" maxLength={5000} className="min-h-16" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-2">
          <Label htmlFor="ms-date">Target date</Label>
          <Popover open={pickOpen} onOpenChange={setPickOpen}>
            <PopoverTrigger asChild>
              <Button id="ms-date" type="button" variant="outline" className={cn("justify-start gap-2 font-normal", !target && "text-muted-foreground")}>
                <CalendarDays className="size-4 text-muted-foreground" />
                {target ? formatPlainDate(target, { month: "short", day: "numeric", year: "numeric" }) : "Pick a date"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={plainToDate(target)} defaultMonth={plainToDate(target)} onSelect={(d) => { setTarget(d ? dateToPlain(d) : null); setPickOpen(false); }} />
              {target ? <div className="border-t p-2"><Button type="button" size="xs" variant="ghost" className="w-full" onClick={() => { setTarget(null); setPickOpen(false); }}>Clear date</Button></div> : null}
            </PopoverContent>
          </Popover>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="ms-state">State</Label>
          <Select value={state} onValueChange={(v) => setState(v as MilestoneRow["state"])}>
            <SelectTrigger id="ms-state" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="done">Done</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={save.isPending}>{save.isPending ? <ButtonSpinner /> : null}{milestone ? "Save" : "Create milestone"}</Button>
      </DialogFooter>
    </form>
  );
}

const GROUPS: { key: "in_progress" | "todo" | "done"; label: string }[] = [
  { key: "in_progress", label: "In progress" },
  { key: "todo", label: "To do" },
  { key: "done", label: "Done" },
];

function MilestoneSheet({ projectKey, id, onClose, onEdit, editable }: { projectKey: string; id: string | null; onClose: () => void; onEdit: (m: MilestoneRow) => void; editable: boolean }) {
  const q = useMilestone(id);
  const item = useItemSheet();
  const m = q.data;
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <SheetHeader className="border-b p-4 pr-12">
          <SheetTitle className="flex items-center gap-2"><Flag className="size-4 text-primary" />{m?.name ?? <Skeleton className="h-5 w-40" />}</SheetTitle>
          <SheetDescription asChild>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {m ? <><TargetDate m={m} /><Badge variant="outline" className={cn("h-5 px-1.5 text-[11px]", STATE_META[m.state].className)}>{STATE_META[m.state].label}</Badge></> : null}
            </div>
          </SheetDescription>
          {m && editable ? <Button size="xs" variant="outline" className="mt-2 w-fit" onClick={() => onEdit(m)}><Pencil className="size-3.5" /> Edit</Button> : null}
        </SheetHeader>
        {!m ? (
          <div className="space-y-3 p-4">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}</div>
        ) : (
          <div className="flex flex-col gap-5 p-4">
            {m.description ? <p className="text-sm whitespace-pre-wrap text-muted-foreground">{m.description}</p> : null}
            <ProgressCell m={m} />
            {m.epic_rollups.length ? (
              <section>
                <h3 className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Epics</h3>
                <ul className="flex flex-col gap-1.5">
                  {m.epic_rollups.map((e) => (
                    <li key={e.id}>
                      <button type="button" onClick={() => item.open(projectKey, e.number)} className="flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-[13px] transition-colors hover:bg-accent/50">
                        <Zap className="size-3.5 shrink-0 text-violet-500" />
                        <span className="font-mono text-[11px] text-muted-foreground">{e.key}</span>
                        <span className="min-w-0 flex-1 truncate font-medium">{e.title}</span>
                        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{e.children_done}/{e.children}</span>
                        <span className="h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-muted"><span className="block h-full rounded-full bg-violet-500" style={{ width: `${pct(e.children_done, e.children)}%` }} /></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            {GROUPS.map((g) => (
              <TicketGroup key={g.key} label={g.label} cards={m.tickets[g.key]} onOpen={(c) => item.open(projectKey, c.number)} />
            ))}
            {!m.total ? <p className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">No tickets yet. Set a ticket&apos;s Milestone field to link it here.</p> : null}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function TicketGroup({ label, cards, onOpen }: { label: string; cards: Card[]; onOpen: (c: Card) => void }) {
  if (!cards.length) return null;
  return (
    <section>
      <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {label} <span className="font-normal tabular-nums">{cards.length}</span>
      </h3>
      <ul className="divide-y overflow-hidden rounded-lg border">
        {cards.map((c) => (
          <li key={c.id}>
            <button type="button" onClick={() => onOpen(c)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] transition-colors hover:bg-accent/50">
              <StatusIcon category={c.category} className="size-3.5" />
              <span className="w-16 shrink-0 truncate font-mono text-[11px] text-muted-foreground">{c.key}</span>
              <span className={cn("min-w-0 flex-1 truncate", c.category === "done" && "text-muted-foreground")}>{c.title}</span>
              {c.priority !== "none" ? <PriorityIcon priority={c.priority} className="size-3.5" /> : null}
              <PointsChip points={c.story_points} />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
