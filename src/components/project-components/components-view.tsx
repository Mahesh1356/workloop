"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Component as ComponentIcon, MoreHorizontal, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import Link from "@/components/app/link";
import { MilestonesSkeleton } from "@/components/app/skeletons";
import { ViewHeader } from "@/components/common/page";
import { PendingButton } from "@/components/common/pending-button";
import { UserAvatar } from "@/components/common/user-avatar";
import { AssigneePicker, personName } from "@/components/items/pickers";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { errorText } from "@/lib/client/action-toast";
import { usePeople } from "@/lib/client/hooks";
import { useComponents, useDeleteComponent, useSaveComponent, type ComponentRow } from "./hooks";

const tickets = (n: number) => `${n} ticket${n === 1 ? "" : "s"}`;

function Person({ id, none }: { id: string | null; none: string }) {
  const { data: people } = usePeople();
  if (!id) return <span className="text-muted-foreground">{none}</span>;
  const p = personName(people, id);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <UserAvatar user={p} size="xs" />
      <span className="truncate">{p?.display_name ?? "Unknown"}</span>
    </span>
  );
}

/** How many tickets have it and how many are done; opens the list with just those tickets. */
function Tickets({ c, projectKey }: { c: ComponentRow; projectKey: string }) {
  if (!c.total) return <span className="text-muted-foreground">No tickets</span>;
  return (
    <Link href={`/p/${projectKey}/list?component=${c.id}`} aria-label={`See ${tickets(c.total)} in ${c.name}`} className="group/tickets flex max-w-48 flex-col gap-1 rounded-sm">
      <span className="flex items-center justify-between gap-3 text-xs tabular-nums">
        <span className="font-medium underline-offset-2 group-hover/tickets:underline">{tickets(c.total)}</span>
        <span className="text-muted-foreground">{c.done} done</span>
      </span>
      <Progress value={(c.done / c.total) * 100} color="var(--status-done)" />
    </Link>
  );
}

/** /p/KEY/components: the project's parts, who leads them and how much work each one has. */
export function ComponentsView({ projectKey }: { projectKey: string }) {
  const q = useComponents(projectKey);
  const [edit, setEdit] = useState<ComponentRow | "new" | null>(null);
  const [deleting, setDeleting] = useState<ComponentRow | null>(null);

  if (q.isLoading && !q.data) return <MilestonesSkeleton />;
  if (!q.data) {
    return (
      <Empty className="m-4 border md:m-6">
        <EmptyHeader>
          <EmptyMedia variant="icon"><TriangleAlert /></EmptyMedia>
          <EmptyTitle>Couldn&apos;t load components</EmptyTitle>
          <EmptyDescription>{errorText(q.error, "Check your connection and try again.")}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button variant="outline" onClick={() => q.refetch()}>Try again</Button></EmptyContent>
      </Empty>
    );
  }
  const rows = q.data.items;
  const admin = q.data.my_role === "admin";

  const menu = (c: ComponentRow) =>
    admin ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" variant="ghost" aria-label={`${c.name} actions`}><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEdit(c)}><Pencil /> Edit</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(c)}><Trash2 /> Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <ViewHeader
        contained
        title="Components"
        meta={rows.length ? <span>{rows.length} {rows.length === 1 ? "component" : "components"}</span> : null}
        actions={admin ? <Button size="sm" className="h-8" onClick={() => setEdit("new")}><Plus /> New component</Button> : null}
      />
      {!rows.length ? (
        <Empty className="m-4 border md:m-6">
          <EmptyHeader>
            <EmptyMedia variant="icon"><ComponentIcon /></EmptyMedia>
            <EmptyTitle>No components yet</EmptyTitle>
            <EmptyDescription>
              Components are the parts of a project, like Authentication or Payments. Add them to tickets to see which part the work belongs to.
              {admin ? "" : " A project admin can create them."}
            </EmptyDescription>
          </EmptyHeader>
          {admin ? <EmptyContent><Button onClick={() => setEdit("new")}><Plus /> Create a component</Button></EmptyContent> : null}
        </Empty>
      ) : (
        <div className="page-width px-4 py-4 md:px-6">
          <div className="hidden overflow-hidden rounded-xl border bg-card md:block">
            <table className="w-full text-ui">
              <thead>
                <tr className="border-b bg-muted/30 text-left text-xs text-muted-foreground">
                  <th className="px-4 py-2 font-medium">Component</th>
                  <th className="px-3 py-2 font-medium">Lead</th>
                  <th className="px-3 py-2 font-medium">Default assignee</th>
                  <th className="px-3 py-2 font-medium">Tickets</th>
                  <th className="w-10"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td className="max-w-80 px-4 py-3">
                      <span className="flex items-center gap-2 font-medium"><ComponentIcon className="size-4 shrink-0 text-muted-foreground" /> <span className="truncate">{c.name}</span></span>
                      {c.description ? <p className="mt-0.5 line-clamp-2 pl-6 text-xs whitespace-pre-line text-muted-foreground">{c.description}</p> : null}
                    </td>
                    <td className="max-w-44 px-3 py-3"><Person id={c.lead_id} none="No lead" /></td>
                    <td className="max-w-44 px-3 py-3"><Person id={c.default_assignee_id} none="Unassigned" /></td>
                    <td className="w-52 px-3 py-3"><Tickets c={c} projectKey={projectKey} /></td>
                    <td className="px-2 py-3 text-right">{menu(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="flex flex-col gap-2 md:hidden">
            {rows.map((c) => (
              <li key={c.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3 text-ui">
                <div className="flex items-center gap-2">
                  <ComponentIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                  {menu(c)}
                </div>
                {c.description ? <p className="text-xs whitespace-pre-line text-muted-foreground">{c.description}</p> : null}
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 text-xs">
                  <dt className="text-muted-foreground">Lead</dt>
                  <dd className="min-w-0"><Person id={c.lead_id} none="No lead" /></dd>
                  <dt className="text-muted-foreground">Default assignee</dt>
                  <dd className="min-w-0"><Person id={c.default_assignee_id} none="Unassigned" /></dd>
                </dl>
                <Tickets c={c} projectKey={projectKey} />
              </li>
            ))}
          </ul>
        </div>
      )}

      <Dialog open={edit !== null} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="sm:max-w-md">
          {edit ? <ComponentForm key={edit === "new" ? "new" : edit.id} projectKey={projectKey} component={edit === "new" ? null : edit} onDone={() => setEdit(null)} /> : null}
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          {deleting ? <DeleteComponent projectKey={projectKey} component={deleting} others={rows.filter((c) => c.id !== deleting.id)} onDone={() => setDeleting(null)} /> : null}
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function ComponentForm({ projectKey, component, onDone }: { projectKey: string; component: ComponentRow | null; onDone: () => void }) {
  const save = useSaveComponent(projectKey);
  const [name, setName] = useState(component?.name ?? "");
  const [description, setDescription] = useState(component?.description ?? "");
  const [lead, setLead] = useState<string | null>(component?.lead_id ?? null);
  const [assignee, setAssignee] = useState<string | null>(component?.default_assignee_id ?? null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim() || save.isPending) return;
    try {
      await save.mutateAsync({
        ...(component ? { id: component.id, version: component.version } : {}),
        name: name.trim(),
        description: description.trim() || null,
        lead_id: lead,
        default_assignee_id: assignee,
      });
      toast.success(component ? "Component saved" : "Component created");
      onDone();
    } catch (err) {
      toast.error("Couldn't save the component", { description: errorText(err) });
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4">
      <DialogHeader>
        <DialogTitle>{component ? "Edit component" : "New component"}</DialogTitle>
        <DialogDescription>A part of this project that tickets can belong to.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="component-name">Name</Label>
        <Input id="component-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Authentication" maxLength={60} autoFocus />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="component-description">Description</Label>
        <Textarea id="component-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does it cover?" maxLength={1000} className="min-h-16" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid min-w-0 gap-1">
          <span className="text-sm font-medium">Lead</span>
          <AssigneePicker value={lead} onChange={setLead} label="Lead" ariaLabel="Lead" />
        </div>
        <div className="grid min-w-0 gap-1">
          <span className="text-sm font-medium">Default assignee</span>
          <AssigneePicker value={assignee} onChange={setAssignee} label="Default assignee" ariaLabel="Default assignee" />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">New tickets with this component go to the default assignee, unless someone else is chosen.</p>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        <PendingButton type="submit" pending={save.isPending} disabled={!name.trim()}>{component ? "Save" : "Create component"}</PendingButton>
      </DialogFooter>
    </form>
  );
}

const JUST_REMOVE = "remove";

function DeleteComponent({ projectKey, component: c, others, onDone }: { projectKey: string; component: ComponentRow; others: ComponentRow[]; onDone: () => void }) {
  const remove = useDeleteComponent(projectKey);
  const [target, setTarget] = useState(JUST_REMOVE);
  const run = async () => {
    try {
      await remove.mutateAsync({ id: c.id, moveTo: target === JUST_REMOVE ? null : target });
      toast.success(`${c.name} deleted`);
      onDone();
    } catch (e) {
      toast.error("Couldn't delete the component", { description: errorText(e) });
    }
  };
  return (
    <>
      <AlertDialogHeader>
        <AlertDialogTitle>Delete {c.name}?</AlertDialogTitle>
        <AlertDialogDescription>
          {c.total ? `${tickets(c.total)} ${c.total === 1 ? "has" : "have"} this component. The tickets themselves stay.` : "No tickets have this component."} This can&apos;t be undone.
        </AlertDialogDescription>
      </AlertDialogHeader>
      {c.total && others.length ? (
        <div className="grid gap-2">
          <Label htmlFor="component-target">What happens to its tickets</Label>
          <Select value={target} onValueChange={setTarget}>
            <SelectTrigger id="component-target" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={JUST_REMOVE}>Only remove this component</SelectItem>
              {others.map((o) => <SelectItem key={o.id} value={o.id}>Change it to {o.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      <AlertDialogFooter>
        <AlertDialogCancel>Cancel</AlertDialogCancel>
        <PendingButton variant="destructive" pending={remove.isPending} onClick={run}>Delete component</PendingButton>
      </AlertDialogFooter>
    </>
  );
}
