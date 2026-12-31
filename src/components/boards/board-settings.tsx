"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Check, ChevronDown, Globe, Plus, Trash2, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/common/user-avatar";
import { StatusIcon } from "@/components/common/item-meta";
import { PendingButton } from "@/components/common/pending-button";
import { useMe, usePeople, useProjects } from "@/lib/client/hooks";
import { useTeams } from "@/components/settings/hooks";
import { errorText } from "@/components/planning/hooks";
import { boardColumns, unmappedStatuses, type CustomColumn, type StatusCategory } from "@/lib/shared/combined-board";
import { cn } from "@/lib/utils";
import { useDeleteBoard, useShareBoard, useUpdateBoard } from "./hooks";
import type { BoardRow, BoardStatus, CombinedBoardData } from "./types";

const CATEGORY_NAME: Record<StatusCategory, string> = { todo: "To do", in_progress: "In progress", done: "Done" };
const ORDER: StatusCategory[] = ["todo", "in_progress", "done"];

/** Status names on this board, one each, in workflow order (type, then position). */
function statusNames(statuses: BoardStatus[]) {
  const seen = new Map<string, BoardStatus>();
  for (const s of [...statuses].sort((a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || a.position - b.position)) {
    if (!seen.has(s.name.toLowerCase())) seen.set(s.name.toLowerCase(), s);
  }
  return [...seen.values()];
}

/** Custom columns to start from: the three status types with every status name in them. */
function startColumns(statuses: BoardStatus[]): CustomColumn[] {
  const names = statusNames(statuses);
  return ORDER.map((c) => ({ name: CATEGORY_NAME[c], statuses: names.filter((s) => s.category === c).map((s) => s.name) }));
}

export function BoardSettings({ open, onOpenChange, data }: { open: boolean; onOpenChange: (o: boolean) => void; data: CombinedBoardData }) {
  const board = data.board;
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg" data-testid="board-settings">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle>{board.mine ? "Board settings" : board.name}</SheetTitle>
          <SheetDescription>
            {board.mine
              ? "A combined board shows tickets from several projects. Each card keeps its project's own status."
              : `Shared with you by ${board.owner?.display_name ?? "someone"}. Only they can change it; you see only tickets you may see.`}
          </SheetDescription>
        </SheetHeader>
        {open ? (
          board.mine ? (
            <Tabs defaultValue="board" className="gap-0">
              <TabsList className="mx-5 mt-4 w-auto self-start">
                <TabsTrigger value="board">Board</TabsTrigger>
                <TabsTrigger value="columns">Columns</TabsTrigger>
                <TabsTrigger value="sharing">Sharing</TabsTrigger>
              </TabsList>
              <TabsContent value="board">
                <GeneralForm data={data} onDone={() => onOpenChange(false)} />
              </TabsContent>
              <TabsContent value="columns">
                <ColumnsForm data={data} onDone={() => onOpenChange(false)} />
              </TabsContent>
              <TabsContent value="sharing">
                <ShareForm board={board} onDone={() => onOpenChange(false)} />
              </TabsContent>
            </Tabs>
          ) : (
            <div className="space-y-2 px-5 py-4">
              <Label>Query</Label>
              <pre className="rounded-lg border bg-muted/40 p-3 font-mono text-xs whitespace-pre-wrap">{board.wql || "All tickets you can see"}</pre>
            </div>
          )
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

function GeneralForm({ data, onDone }: { data: CombinedBoardData; onDone: () => void }) {
  const board = data.board;
  const router = useRouter();
  const save = useUpdateBoard(board.id);
  const remove = useDeleteBoard();
  const { data: projects } = useProjects();
  const [name, setName] = useState(board.name);
  const [wql, setWql] = useState(board.wql);
  const [home, setHome] = useState(board.project_id ?? "none");
  const [lanes, setLanes] = useState(board.swimlane);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const changed = name.trim() !== board.name || wql !== board.wql || (home === "none" ? null : home) !== board.project_id || lanes !== board.swimlane;

  const submit = () => {
    setProblem(null);
    save.mutate(
      { version: board.version, name: name.trim(), wql, project_id: home === "none" ? null : home, swimlane: lanes },
      {
        onSuccess: () => {
          toast.success("Board saved");
          onDone();
        },
        onError: (e) => setProblem(errorText(e)),
      },
    );
  };

  return (
    <div className="flex flex-col">
      <div className="space-y-5 px-5 py-4">
        <div className="space-y-1.5">
          <Label htmlFor="board-name">Name</Label>
          <Input id="board-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="board-wql">Which tickets (WQL)</Label>
          <Textarea
            id="board-wql"
            value={wql}
            onChange={(e) => setWql(e.target.value)}
            rows={3}
            className="font-mono text-xs"
            placeholder="project IN (WEB, APP) AND sprint IN openSprints()"
            spellCheck={false}
          />
          <p className="text-xs text-muted-foreground">Leave it empty for every ticket you can see. Viewers only see tickets they may see.</p>
          {problem ? (
            <p className="text-xs text-destructive" role="alert">
              {problem}
            </p>
          ) : null}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Shown under</Label>
            <Select value={home} onValueChange={setHome}>
              <SelectTrigger className="w-full" aria-label="Shown under">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Boards only</SelectItem>
                {(projects ?? [])
                  .filter((p) => !p.archived_at)
                  .map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.key} · {p.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Rows</Label>
            <Select value={lanes} onValueChange={(v) => setLanes(v as BoardRow["swimlane"])}>
              <SelectTrigger className="w-full" aria-label="Rows">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">None</SelectItem>
                <SelectItem value="project">By project</SelectItem>
                <SelectItem value="assignee">By assignee</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <div className="rounded-lg border border-destructive/30 p-3">
          <p className="text-ui font-medium">Delete board</p>
          <p className="mt-0.5 text-xs text-muted-foreground">The tickets stay in their projects. People it&apos;s shared with lose it.</p>
          {confirm ? (
            <div className="mt-2 flex gap-2">
              <PendingButton
                size="sm"
                variant="destructive"
                pending={remove.isPending}
                onClick={() =>
                  remove.mutate(board.id, {
                    onSuccess: () => {
                      toast.success("Board deleted");
                      router.push(board.project_id ? `/p/${data.projects.find((p) => p.id === board.project_id)?.key ?? ""}` : "/boards");
                    },
                    onError: (e) => toast.error("Couldn't delete the board", { description: errorText(e) }),
                  })
                }
              >
                Yes, delete
              </PendingButton>
              <Button size="sm" variant="ghost" onClick={() => setConfirm(false)}>
                Keep it
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" className="mt-2 text-destructive" onClick={() => setConfirm(true)}>
              <Trash2 /> Delete board
            </Button>
          )}
        </div>
      </div>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background px-5 py-3">
        <Button variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <PendingButton size="sm" disabled={!changed || !name.trim()} pending={save.isPending} onClick={submit}>
          Save
        </PendingButton>
      </div>
    </div>
  );
}

function ColumnsForm({ data, onDone }: { data: CombinedBoardData; onDone: () => void }) {
  const board = data.board;
  const save = useUpdateBoard(board.id);
  const names = useMemo(() => statusNames(data.statuses), [data.statuses]);
  const [mode, setMode] = useState<"types" | "own">(board.columns?.length ? "own" : "types");
  const [cols, setCols] = useState<CustomColumn[]>(board.columns?.length ? board.columns : startColumns(data.statuses));
  const unmapped = mode === "own" ? unmappedStatuses(boardColumns(cols), names) : [];
  const nextColumns = mode === "types" ? null : cols;
  const changed = JSON.stringify(nextColumns) !== JSON.stringify(board.columns?.length ? board.columns : null);

  const update = (i: number, c: Partial<CustomColumn>) => setCols((l) => l.map((x, j) => (j === i ? { ...x, ...c } : x)));
  const move = (i: number, d: -1 | 1) =>
    setCols((l) => {
      const n = [...l];
      const [x] = n.splice(i, 1);
      n.splice(i + d, 0, x!);
      return n;
    });
  const toggleStatus = (i: number, name: string) =>
    setCols((l) =>
      l.map((x, j) => {
        const has = x.statuses.some((s) => s.toLowerCase() === name.toLowerCase());
        if (j === i) return { ...x, statuses: has ? x.statuses.filter((s) => s.toLowerCase() !== name.toLowerCase()) : [...x.statuses, name] };
        // A status sits in one column only.
        return has ? x : { ...x, statuses: x.statuses.filter((s) => s.toLowerCase() !== name.toLowerCase()) };
      }),
    );

  return (
    <div className="flex flex-col">
      <div className="space-y-4 px-5 py-4">
        <RadioGroup value={mode} onValueChange={(v) => setMode(v as "types" | "own")} className="gap-2">
          <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3", mode === "types" && "border-foreground/30 bg-muted/40")}>
            <RadioGroupItem value="types" className="mt-0.5" />
            <span>
              <span className="block text-ui font-medium">To do, In progress, Done</span>
              <span className="block text-xs text-muted-foreground">
                Works for any mix of projects. A card dropped in a column gets its project&apos;s first status of that type.
              </span>
            </span>
          </label>
          <label className={cn("flex cursor-pointer items-start gap-3 rounded-lg border p-3", mode === "own" && "border-foreground/30 bg-muted/40")}>
            <RadioGroupItem value="own" className="mt-0.5" />
            <span>
              <span className="block text-ui font-medium">My own columns</span>
              <span className="block text-xs text-muted-foreground">
                Group status names from any project, like &quot;In review&quot; and &quot;QA&quot; in one column.
              </span>
            </span>
          </label>
        </RadioGroup>

        {mode === "own" ? (
          <div className="space-y-2">
            {cols.map((c, i) => (
              <div key={i} className="space-y-2 rounded-lg border p-3" data-testid={`column-editor-${i}`}>
                <div className="flex items-center gap-1.5">
                  <Input
                    value={c.name}
                    maxLength={40}
                    onChange={(e) => update(i, { name: e.target.value })}
                    aria-label={`Column ${i + 1} name`}
                    className="h-8"
                  />
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                    aria-label={`Move column ${i + 1} left`}
                  >
                    <ArrowUp />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    disabled={i === cols.length - 1}
                    onClick={() => move(i, 1)}
                    aria-label={`Move column ${i + 1} right`}
                  >
                    <ArrowDown />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-8"
                    disabled={cols.length === 1}
                    onClick={() => setCols((l) => l.filter((_, j) => j !== i))}
                    aria-label={`Remove column ${i + 1}`}
                  >
                    <X />
                  </Button>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {c.statuses.map((s) => {
                    const st = names.find((n) => n.name.toLowerCase() === s.toLowerCase());
                    return (
                      <span key={s} className="inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-xs">
                        {st ? <StatusIcon category={st.category} color={st.color} className="size-3" /> : null}
                        {s}
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-foreground"
                          onClick={() => toggleStatus(i, s)}
                          aria-label={`Remove ${s} from ${c.name}`}
                        >
                          <X className="size-3" />
                        </button>
                      </span>
                    );
                  })}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button size="sm" variant="ghost" className="h-6 px-1.5 text-xs text-muted-foreground">
                        <Plus className="size-3" /> Status <ChevronDown className="size-3" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="max-h-72 min-w-48 overflow-y-auto">
                      <DropdownMenuLabel className="text-2xs text-muted-foreground">Statuses on this board</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      {names.map((s) => (
                        <DropdownMenuCheckboxItem
                          key={s.id}
                          checked={c.statuses.some((x) => x.toLowerCase() === s.name.toLowerCase())}
                          onCheckedChange={() => toggleStatus(i, s.name)}
                          onSelect={(e) => e.preventDefault()}
                          className="gap-2"
                        >
                          <StatusIcon category={s.category} color={s.color} className="size-3.5" />
                          {s.name}
                        </DropdownMenuCheckboxItem>
                      ))}
                      {!names.length ? <p className="px-2 py-1.5 text-xs text-muted-foreground">No tickets yet, so no statuses to pick.</p> : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            ))}
            <Button
              size="sm"
              variant="outline"
              disabled={cols.length >= 12}
              onClick={() => setCols((l) => [...l, { name: `Column ${l.length + 1}`, statuses: [] }])}
            >
              <Plus /> Add column
            </Button>
            {unmapped.length ? (
              <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted-foreground" data-testid="unmapped-statuses">
                Not on the board: {unmapped.join(", ")}. Tickets in these statuses are hidden until you add them to a column.
              </p>
            ) : (
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <Check className="size-3.5" /> Every status on this board has a column.
              </p>
            )}
          </div>
        ) : null}
      </div>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background px-5 py-3">
        <Button variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <PendingButton
          size="sm"
          disabled={!changed || (mode === "own" && cols.some((c) => !c.name.trim()))}
          pending={save.isPending}
          onClick={() =>
            save.mutate(
              { version: board.version, columns: nextColumns },
              {
                onSuccess: () => {
                  toast.success("Columns saved");
                  onDone();
                },
                onError: (e) => toast.error("Couldn't save the columns", { description: errorText(e) }),
              },
            )
          }
        >
          Save
        </PendingButton>
      </div>
    </div>
  );
}

function ShareForm({ board, onDone }: { board: BoardRow; onDone: () => void }) {
  const share = useShareBoard(board.id);
  const { data: me } = useMe();
  const { data: teams } = useTeams();
  const { data: people } = usePeople();
  const [everyone, setEveryone] = useState(board.shares?.everyone ?? false);
  const [teamIds, setTeamIds] = useState<string[]>(board.shares?.teams ?? []);
  const [peopleIds, setPeopleIds] = useState<string[]>(board.shares?.people ?? []);
  const [q, setQ] = useState("");
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  const others = (people ?? []).filter((p) => p.user_id !== me?.user.user_id && p.workspace_role !== "guest");
  const matches = others.filter((p) => `${p.display_name} ${p.email}`.toLowerCase().includes(q.trim().toLowerCase()));
  const changed =
    everyone !== (board.shares?.everyone ?? false) ||
    JSON.stringify([...teamIds].sort()) !== JSON.stringify([...(board.shares?.teams ?? [])].sort()) ||
    JSON.stringify([...peopleIds].sort()) !== JSON.stringify([...(board.shares?.people ?? [])].sort());

  return (
    <div className="flex flex-col">
      <section className="space-y-2 border-b px-5 py-4">
        <div className="flex items-start gap-3">
          <Globe className="mt-0.5 size-4 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <Label htmlFor="board-share-everyone" className="text-sm font-medium">
              Everyone in the workspace
            </Label>
            <p className="text-xs text-muted-foreground">They see it read-only, with only the tickets they may see.</p>
          </div>
          <Switch id="board-share-everyone" checked={everyone} onCheckedChange={setEveryone} />
        </div>
      </section>
      <section className="space-y-2 border-b px-5 py-4">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Users className="size-4 text-muted-foreground" /> Teams
        </p>
        {!teams ? (
          <Skeleton className="h-16 w-full" />
        ) : !teams.length ? (
          <p className="text-xs text-muted-foreground">No teams yet.</p>
        ) : (
          <ul className="space-y-1">
            {teams.map((t) => (
              <li key={t.id}>
                <label className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/60">
                  <Checkbox checked={teamIds.includes(t.id)} onCheckedChange={() => setTeamIds((l) => toggle(l, t.id))} />
                  <span className="min-w-0 flex-1 truncate">{t.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {t.members.length} {t.members.length === 1 ? "person" : "people"}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="space-y-2 px-5 py-4">
        <p className="text-sm font-medium">People</p>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people…" aria-label="Search people" className="h-8" />
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {matches.map((p) => (
            <li key={p.user_id}>
              <label className="flex items-center gap-2 rounded-md px-1 py-1 text-sm hover:bg-muted/60">
                <Checkbox checked={peopleIds.includes(p.user_id)} onCheckedChange={() => setPeopleIds((l) => toggle(l, p.user_id))} />
                <UserAvatar user={p} size="xs" />
                <span className="min-w-0 flex-1 truncate">{p.display_name}</span>
              </label>
            </li>
          ))}
          {!people ? (
            <li>
              <Skeleton className="h-24 w-full" />
            </li>
          ) : matches.length === 0 ? (
            <li className="px-1 py-2 text-xs text-muted-foreground">No one found.</li>
          ) : null}
        </ul>
      </section>
      <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background px-5 py-3">
        <Button variant="ghost" size="sm" onClick={onDone}>
          Cancel
        </Button>
        <PendingButton
          size="sm"
          disabled={!changed}
          pending={share.isPending}
          onClick={() =>
            share.mutate(
              { everyone, teams: teamIds, people: peopleIds },
              {
                onSuccess: () => {
                  toast.success("Sharing saved");
                  onDone();
                },
                onError: (e) => toast.error("Couldn't save sharing", { description: errorText(e) }),
              },
            )
          }
        >
          Save
        </PendingButton>
      </div>
    </div>
  );
}
