"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ChevronRight, Crown, MoreHorizontal, Pencil, Plus, Search, Trash2, UserPlus, UsersRound, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { errorText } from "@/lib/client/action-toast";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/common/user-avatar";
import { del, patch, post } from "@/lib/client/api";
import { qk, usePeople } from "@/lib/client/hooks";
import { sk, useTeams, type Team } from "./hooks";
import { SettingsPage } from "./settings-nav";

export function TeamsSettings() {
  const { data: teams, isLoading } = useTeams();
  const [editing, setEditing] = useState<Team | "new" | null>(null);
  return (
    <SettingsPage
      title="Teams"
      description="Groups of people. Add a team to a project and everyone in it gets that role. A team's leads can see its people's numbers on the dashboard if their role allows it."
      actions={<Button size="sm" onClick={() => setEditing("new")}><Plus /> New team</Button>}
    >
      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}</div>
      ) : !teams?.length ? (
        <Empty className="rounded-xl border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon"><UsersRound /></EmptyMedia>
            <EmptyTitle>No teams yet</EmptyTitle>
            <EmptyDescription>Create teams like Design, Mobile or Support, then give a whole team access to a project in one step.</EmptyDescription>
          </EmptyHeader>
          <Button size="sm" onClick={() => setEditing("new")}><Plus /> New team</Button>
        </Empty>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {teams.map((t) => <TeamCard key={t.id} team={t} onEdit={() => setEditing(t)} />)}
        </div>
      )}
      <TeamDialog team={editing} onClose={() => setEditing(null)} />
    </SettingsPage>
  );
}

function useRefreshTeams() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: sk.teams }), qc.invalidateQueries({ queryKey: sk.people })]);
}

/** Cards show this many people; the rest are in the side panel. */
const CARD_LIMIT = 5;

/** Leads first, then A–Z by name. */
function sortMembers<T extends { is_lead: boolean; display_name: string }>(members: T[]): T[] {
  return [...members].sort((a, b) => Number(b.is_lead) - Number(a.is_lead) || a.display_name.localeCompare(b.display_name));
}

function TeamCard({ team, onEdit }: { team: Team; onEdit: () => void }) {
  const refresh = useRefreshTeams();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const remove = useMutation({
    mutationFn: (userId: string) => del(`/teams/${team.id}/members/${userId}`),
    onSuccess: () => toast.success(`Removed from ${team.name}`),
    onError: (e) => toast.error(errorText(e, "Couldn't remove from the team")),
    onSettled: refresh,
  });
  const lead = useMutation({
    mutationFn: ({ userId, isLead }: { userId: string; isLead: boolean }) => patch(`/teams/${team.id}/members/${userId}`, { is_lead: isLead }),
    onSuccess: (_r, v) => {
      const name = team.members.find((m) => m.user_id === v.userId)?.display_name ?? "They";
      toast.success(v.isLead ? `${name} now leads ${team.name}` : `${name} is no longer a lead of ${team.name}`);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't change the team lead")),
    onSettled: refresh,
  });
  const add = useMutation({
    mutationFn: (ids: string[]) => post(`/teams/${team.id}/members`, { user_ids: ids }),
    onSuccess: (_r, ids) => toast.success(ids.length === 1 ? `Added to ${team.name}` : `${ids.length} people added to ${team.name}`),
    onError: (e) => toast.error(errorText(e, "Couldn't add to the team")),
    onSettled: refresh,
  });
  const destroy = useMutation({
    mutationFn: () => del(`/teams/${team.id}`),
    meta: { toast: { loading: `Deleting ${team.name}…`, success: `${team.name} was deleted`, error: "Couldn't delete the team" } },
    onSettled: refresh,
  });
  const sorted = sortMembers(team.members);
  const shown = sorted.slice(0, CARD_LIMIT);
  const [allOpen, setAllOpen] = useState(false);
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const filtered = sorted.filter((m) => !term || m.display_name.toLowerCase().includes(term) || m.email.toLowerCase().includes(term));
  const row = (m: Team["members"][number]) => (
        <li key={m.user_id} {...pendingProps(remove.isPending && remove.variables === m.user_id)} className={cn("group flex items-center gap-2.5 px-4 py-2", pendingClass(remove.isPending && remove.variables === m.user_id))}>
          <UserAvatar user={m} size="sm" />
          <span className="min-w-0 truncate text-sm">{m.display_name}</span>
          {m.is_lead ? <Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-3xs font-medium">Lead</Badge> : null}
          <span className="flex-1" />
          <span className="hidden max-w-[45%] min-w-0 truncate text-xs text-muted-foreground sm:inline">{m.email}</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <PendingButton
                variant="ghost"
                size="icon-xs"
                className={cn(
                  "data-[pending]:opacity-100 md:focus-visible:opacity-100",
                  m.is_lead ? "text-warning" : "text-muted-foreground opacity-100 md:opacity-0 md:group-hover:opacity-100",
                )}
                aria-label={m.is_lead ? `Remove ${m.display_name} as lead` : `Make ${m.display_name} a lead`}
                aria-pressed={m.is_lead}
                pending={lead.isPending && lead.variables?.userId === m.user_id}
                onClick={() => lead.mutate({ userId: m.user_id, isLead: !m.is_lead })}
              >
                <Crown />
              </PendingButton>
            </TooltipTrigger>
            <TooltipContent>{m.is_lead ? "Lead · click to remove" : "Make lead"}</TooltipContent>
          </Tooltip>
          <PendingButton
            variant="ghost"
            size="icon-xs"
            className="text-muted-foreground opacity-100 data-[pending]:opacity-100 md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"
            aria-label={`Remove ${m.display_name}`}
            pending={remove.isPending && remove.variables === m.user_id}
            onClick={() => remove.mutate(m.user_id)}
          >
            <X />
          </PendingButton>
        </li>
  );
  return (
    <section className="flex flex-col rounded-xl border bg-card">
      <header className="flex items-start gap-3 border-b px-4 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg tint [--tint:var(--tone-violet)]"><UsersRound className="size-4" /></span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold">{team.name}</h2>
          <p className="truncate text-xs text-muted-foreground">
            {team.members.length} {team.members.length === 1 ? "person" : "people"} · {team.project_count} {team.project_count === 1 ? "project" : "projects"}
            {team.description ? <> · {team.description}</> : null}
          </p>
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="icon-sm" aria-label={`Actions for ${team.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={onEdit}><Pencil /> Rename</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirmDelete(true)}><Trash2 /> Delete team</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      <ul className="flex-1 divide-y">
        {team.members.length === 0 ? (
          <li className="px-4 py-6 text-center text-xs text-muted-foreground">No one in this team yet.</li>
        ) : (
          shown.map(row)
        )}
      </ul>
      <footer className="flex items-center justify-between gap-2 border-t px-3 py-2">
        <AddPeople className="w-auto" exclude={team.members.map((m) => m.user_id)} onAdd={(ids) => add.mutate(ids)} busy={add.isPending} />
        {sorted.length > CARD_LIMIT ? (
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => setAllOpen(true)}>
            See all {sorted.length} <ChevronRight />
          </Button>
        ) : null}
      </footer>
      <Sheet open={allOpen} onOpenChange={(o) => { setAllOpen(o); if (!o) setQ(""); }}>
        <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg" data-testid="team-panel">
          <SheetHeader className="border-b px-5 py-4">
            <SheetTitle className="flex items-center gap-2">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg tint [--tint:var(--tone-violet)]"><UsersRound className="size-4" /></span>
              {team.name}
            </SheetTitle>
            <SheetDescription>
              {team.members.length} {team.members.length === 1 ? "person" : "people"} · {team.project_count} {team.project_count === 1 ? "project" : "projects"}
            </SheetDescription>
          </SheetHeader>
          <div className="flex items-center gap-2 border-b px-5 py-3">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className="h-8 pl-8" aria-label={`Search ${team.name}`} />
            </div>
            <AddPeople className="w-auto" exclude={team.members.map((m) => m.user_id)} onAdd={(ids) => add.mutate(ids)} busy={add.isPending} />
          </div>
          <ul className="divide-y">
            {filtered.length === 0 ? (
              <li className="px-5 py-8 text-center text-xs text-muted-foreground">No one matches “{q}”.</li>
            ) : filtered.map(row)}
          </ul>
        </SheetContent>
      </Sheet>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {team.name}?</AlertDialogTitle>
            <AlertDialogDescription>People stay in the workspace, but they lose any project or space access they had only through this team.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => destroy.mutate()}>Delete team</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function AddPeople({ exclude, onAdd, busy, className }: { exclude: string[]; onAdd: (ids: string[]) => void; busy?: boolean; className?: string }) {
  const { data: people = [] } = usePeople();
  const [open, setOpen] = useState(false);
  const candidates = people.filter((p) => p.workspace_role !== "guest" && !exclude.includes(p.user_id));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className={cn("w-full justify-start text-muted-foreground", className)} disabled={busy}>
          {busy ? <ButtonSpinner /> : <UserPlus />} Add people
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command>
          <CommandInput placeholder="Search people…" />
          <CommandList>
            <CommandEmpty>Everyone is already in this team.</CommandEmpty>
            <CommandGroup>
              {candidates.map((p) => (
                <CommandItem key={p.user_id} value={`${p.display_name} ${p.email}`} onSelect={() => { onAdd([p.user_id]); setOpen(false); }}>
                  <UserAvatar user={p} size="xs" />
                  <span className="min-w-0 flex-1 truncate">{p.display_name}</span>
                  <span className="truncate text-xs text-muted-foreground">{p.email}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function TeamDialog({ team, onClose }: { team: Team | "new" | null; onClose: () => void }) {
  return (
    <Dialog open={!!team} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="gap-0 p-0 sm:max-w-md">{team ? <TeamForm key={team === "new" ? "new" : team.id} team={team === "new" ? null : team} onClose={onClose} /> : null}</DialogContent>
    </Dialog>
  );
}

function TeamForm({ team, onClose }: { team: Team | null; onClose: () => void }) {
  const refresh = useRefreshTeams();
  const qc = useQueryClient();
  const [name, setName] = useState(team?.name ?? "");
  const [description, setDescription] = useState(team?.description ?? "");
  const save = useMutation({
    mutationFn: () =>
      team
        ? patch(`/teams/${team.id}`, { version: team.version, name: name.trim(), description: description.trim() || null })
        : post("/teams", { name: name.trim(), description: description.trim() || null }),
    onSuccess: () => {
      toast.success(team ? "Team saved" : `${name.trim()} created`, team ? undefined : { description: "Add people to it, then add it to projects." });
      void qc.invalidateQueries({ queryKey: qk.people });
      onClose();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't save the team")),
    onSettled: refresh,
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate(); }}>
      <DialogHeader className="border-b px-5 py-4">
        <DialogTitle>{team ? "Edit team" : "New team"}</DialogTitle>
        <DialogDescription>{team ? "Change the team's name or description." : "Give it a short, clear name."}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4 px-5 py-5">
        <div className="space-y-1.5">
          <Label htmlFor="team-name">Name</Label>
          <Input id="team-name" autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mobile" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="team-desc">Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <Textarea id="team-desc" rows={2} value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} placeholder="What does this team work on?" />
        </div>
      </div>
      <DialogFooter className="border-t px-5 py-3">
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
        <Button type="submit" disabled={!name.trim() || save.isPending}>{save.isPending ? <ButtonSpinner /> : <Check />} {team ? "Save" : "Create team"}</Button>
      </DialogFooter>
    </form>
  );
}
