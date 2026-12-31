"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PendingButton } from "@/components/common/pending-button";
import { ProjectIcon } from "@/components/common/item-meta";
import { useProjects } from "@/lib/client/hooks";
import { errorText } from "@/components/planning/hooks";
import { projectsWql } from "@/lib/shared/combined-board";
import { useCreateBoard } from "./hooks";

/**
 * WL-26: make a combined board. Pick the projects (or write WQL instead), and where the board
 * shows in the left menu. Opens the new board.
 */
export function NewBoardDialog({
  open,
  onOpenChange,
  homeProjectId,
  wql: startWql,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** The project the dialog was opened from: picked, and the board shows under it. */
  homeProjectId?: string | null;
  /** From Advanced search: start from this query. */
  wql?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" data-testid="new-board-dialog">
        <DialogHeader>
          <DialogTitle>New combined board</DialogTitle>
          <DialogDescription>One board for tickets from several projects. Each card keeps its project&apos;s own status.</DialogDescription>
        </DialogHeader>
        {open ? <Form homeProjectId={homeProjectId ?? null} startWql={startWql} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function Form({ homeProjectId, startWql, onDone }: { homeProjectId: string | null; startWql?: string; onDone: () => void }) {
  const router = useRouter();
  const create = useCreateBoard();
  const { data: projects } = useProjects();
  const live = (projects ?? []).filter((p) => !p.archived_at);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<string[]>(homeProjectId ? [homeProjectId] : []);
  const [useWql, setUseWql] = useState(startWql !== undefined);
  const [wql, setWql] = useState(startWql ?? "");
  const [home, setHome] = useState(homeProjectId ?? "none");
  const [problem, setProblem] = useState<string | null>(null);
  const query = useWql ? wql : projectsWql(live.filter((p) => picked.includes(p.id)).map((p) => p.key));
  const ready = name.trim() && (useWql || picked.length > 0);

  const submit = () => {
    setProblem(null);
    create.mutate(
      { name: name.trim(), wql: query, project_id: home === "none" ? null : home },
      {
        onSuccess: (b) => {
          toast.success("Board made");
          onDone();
          router.push(`/boards/${b.id}`);
        },
        onError: (e) => setProblem(errorText(e)),
      },
    );
  };

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) submit();
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor="new-board-name">Name</Label>
        <Input id="new-board-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Back office" autoFocus />
      </div>
      {useWql ? (
        <div className="space-y-1.5">
          <Label htmlFor="new-board-wql">Which tickets (WQL)</Label>
          <Textarea
            id="new-board-wql"
            value={wql}
            onChange={(e) => setWql(e.target.value)}
            rows={3}
            className="font-mono text-xs"
            placeholder="project IN (WEB, APP) AND assignee IN membersOf(Design)"
            spellCheck={false}
          />
          <button type="button" className="text-xs text-muted-foreground underline-offset-2 hover:underline" onClick={() => setUseWql(false)}>
            Pick projects instead
          </button>
        </div>
      ) : (
        <div className="space-y-1.5">
          <Label>Projects</Label>
          <ul className="max-h-56 space-y-0.5 overflow-y-auto rounded-lg border p-1">
            {live.map((p) => (
              <li key={p.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-ui hover:bg-muted/60">
                  <Checkbox
                    checked={picked.includes(p.id)}
                    onCheckedChange={() => setPicked((l) => (l.includes(p.id) ? l.filter((x) => x !== p.id) : [...l, p.id]))}
                    aria-label={`Include ${p.name}`}
                  />
                  <ProjectIcon project={p} className="size-4" />
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="font-mono text-2xs text-muted-foreground">{p.key}</span>
                </label>
              </li>
            ))}
          </ul>
          <button
            type="button"
            className="text-xs text-muted-foreground underline-offset-2 hover:underline"
            onClick={() => {
              setWql(query);
              setUseWql(true);
            }}
          >
            Write a WQL query instead
          </button>
        </div>
      )}
      <div className="space-y-1.5">
        <Label>Show it under</Label>
        <Select value={home} onValueChange={setHome}>
          <SelectTrigger className="w-full" aria-label="Show it under">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Boards only</SelectItem>
            {live.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.key} · {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">It shows in the left menu under that project, and in Boards. Only you see it until you share it.</p>
      </div>
      {problem ? (
        <p className="text-xs text-destructive" role="alert">
          {problem}
        </p>
      ) : null}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <PendingButton type="submit" disabled={!ready} pending={create.isPending}>
          Make board
        </PendingButton>
      </DialogFooter>
    </form>
  );
}
