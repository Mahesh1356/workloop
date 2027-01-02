"use client";

import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Crown, FolderKanban, Link2, MoreHorizontal, Search, ShieldCheck, ShieldOff, UserCheck, UserMinus, UserPlus, UsersRound, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserAvatar } from "@/components/common/user-avatar";
import { errorText, startActionToast } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { del, patch, post } from "@/lib/client/api";
import { qk, useMe, usePeople, useProjects } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { ROLE_HINT, ROLE_LABEL, sk, useAdminPeople, useInvites, type AdminPerson, type Invite } from "./hooks";
import { rolesKey, rolesOf, useRoles } from "./roles-hooks";
import { InviteDialog } from "./invite-dialog";
import { ProjectAccessDialog } from "./project-access";
import { Section, SettingsPage } from "./settings-nav";
import { timeAgo } from "./format";

type Role = AdminPerson["workspace_role"];

const TAB_CLASS =
  "relative h-10 flex-none gap-1.5 rounded-none border-0 bg-transparent px-2.5 text-ui text-muted-foreground shadow-none after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:bg-primary dark:data-[state=active]:bg-transparent";

function TabCount({ n }: { n: number | undefined }) {
  return n === undefined ? null : <span className="rounded-full bg-muted px-1.5 text-2xs tabular-nums text-muted-foreground">{n}</span>;
}

export function PeopleSettings() {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [tab, setTab] = useState("people");
  const { data: people } = useAdminPeople();
  const { data: invites } = useInvites();
  const active = people?.filter((p) => !p.deactivated_at).length;
  const pending = invites?.filter((i) => i.status === "pending").length;
  return (
    <SettingsPage
      title="People"
      description="Everyone in your workspace, their role and how they sign in."
      actions={<Button size="sm" onClick={() => setInviteOpen(true)}><UserPlus /> Invite people</Button>}
    >
      <Tabs value={tab} onValueChange={setTab}>
        <div className="-mx-4 mb-4 overflow-x-auto border-b px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
          <TabsList className="h-10 gap-1 rounded-none bg-transparent p-0">
            <TabsTrigger value="people" className={TAB_CLASS}>
              <UsersRound className="size-4" /> People <TabCount n={active} />
            </TabsTrigger>
            <TabsTrigger value="invites" className={TAB_CLASS}>
              <Link2 className="size-4" /> Invites <TabCount n={pending} />
            </TabsTrigger>
          </TabsList>
        </div>
        <TabsContent value="people"><PeopleList /></TabsContent>
        <TabsContent value="invites"><InvitesList onInvite={() => setInviteOpen(true)} /></TabsContent>
      </Tabs>
      <InviteDialog open={inviteOpen} onOpenChange={setInviteOpen} />
    </SettingsPage>
  );
}

function roleBadge(role: Role, name?: string) {
  const cls = {
    owner: "border-warning/40 bg-warning/10 text-warning",
    admin: "border-primary/30 bg-primary/5 text-primary",
    member: "",
    guest: "border-dashed text-muted-foreground",
  }[role];
  return <Badge variant="outline" className={cn("font-normal", cls)}>{role === "owner" ? <Crown /> : null}{name ?? ROLE_LABEL[role]}</Badge>;
}

function PeopleList() {
  const { data: people, isLoading } = useAdminPeople();
  const { data: me } = useMe();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"active" | "deactivated">("active");
  const qc = useQueryClient();
  const { data: roleData } = useRoles();
  const wsRoles = rolesOf(roleData, "workspace");
  const roleName = (id: string | null) => wsRoles.find((r) => r.id === id)?.name;
  const [transferTo, setTransferTo] = useState<AdminPerson | null>(null);
  const [deactivate, setDeactivate] = useState<AdminPerson | null>(null);
  const [accessFor, setAccessFor] = useState<AdminPerson | null>(null);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: sk.people }), qc.invalidateQueries({ queryKey: qk.people }), qc.invalidateQueries({ queryKey: qk.me })]);
  const update = useMutation({
    mutationFn: ({ p, body }: { p: AdminPerson; body: { role_id?: string; deactivated?: boolean } }) => patch(`/admin/people/${p.user_id}`, { version: p.version, ...body }),
    meta: { busy: (v: { p: AdminPerson; body: { role_id?: string; deactivated?: boolean } }) => (v.body.deactivated === false ? `Letting ${v.p.display_name} sign in again…` : v.body.deactivated ? `Deactivating ${v.p.display_name}…` : undefined) },
    onSuccess: (_d, { p, body }) => {
      toast.success(body.role_id ? `${p.display_name} is now ${roleName(body.role_id) ?? "on a new role"}` : body.deactivated ? `${p.display_name} was deactivated` : `${p.display_name} can sign in again`);
      void qc.invalidateQueries({ queryKey: rolesKey });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't update this person")),
    onSettled: refresh,
  });
  const personBusy = (id: string) => (update.isPending && update.variables?.p.user_id === id) || (transfer.isPending && transfer.variables?.user_id === id);
  const transfer = useMutation({
    mutationFn: (p: AdminPerson) => post(`/admin/people/${p.user_id}/transfer-ownership`),
    onMutate: (p) => ({ t: startActionToast(`Transferring ownership to ${p.display_name}…`) }),
    onSuccess: (_d, p, ctx) => (ctx?.t ?? startActionToast()).success(`${p.display_name} now owns the workspace`, { description: "You are an admin now." }),
    onError: (e, _p, ctx) => (ctx?.t ?? startActionToast()).error(e, "Couldn't transfer ownership"),
    onSettled: refresh,
  });

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (people ?? []).filter((p) => (filter === "active" ? !p.deactivated_at : !!p.deactivated_at)).filter((p) => !term || p.display_name.toLowerCase().includes(term) || p.email.toLowerCase().includes(term));
  }, [people, q, filter]);
  const deactivatedCount = (people ?? []).filter((p) => p.deactivated_at).length;
  const iAmOwner = me?.user.workspace_role === "owner";

  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-col gap-2 border-b px-4 py-3 sm:flex-row sm:items-center md:px-5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or email" className="h-8 pl-8 sm:max-w-xs" aria-label="Search people" />
        </div>
        <div className="seg w-fit">
          {(["active", "deactivated"] as const).map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={filter === f}
              onClick={() => setFilter(f)}
              className="seg-item capitalize"
            >
              {f}{f === "deactivated" && deactivatedCount ? ` (${deactivatedCount})` : ""}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-0 text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="w-full px-4 py-2 font-medium md:px-5">Person</th>
              <th className="px-3 py-2 font-medium">Role</th>
              <th className="hidden px-3 py-2 font-medium sm:table-cell">Two-step</th>
              <th className="hidden px-3 py-2 font-medium md:table-cell">Last sign-in</th>
              <th className="w-12 px-3 py-2"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {isLoading
              ? Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    <td className="px-4 py-3 md:px-5"><div className="flex items-center gap-3"><Skeleton className="size-8 rounded-full" /><div className="space-y-1.5"><Skeleton className="h-3.5 w-32" /><Skeleton className="h-3 w-44" /></div></div></td>
                    <td className="px-3"><Skeleton className="h-5 w-16" /></td>
                    <td className="hidden px-3 sm:table-cell"><Skeleton className="h-4 w-10" /></td>
                    <td className="hidden px-3 md:table-cell"><Skeleton className="h-4 w-16" /></td>
                    <td />
                  </tr>
                ))
              : rows.map((p) => {
                  const self = p.user_id === me?.user.user_id;
                  const canEditOwner = p.workspace_role !== "owner" || iAmOwner;
                  return (
                    <tr
                      key={p.user_id}
                      {...pendingProps(personBusy(p.user_id))}
                      className={cn("group hover:bg-muted/30", p.deactivated_at && "opacity-70", pendingClass(personBusy(p.user_id)))}
                    >
                      <td className="max-w-0 px-4 py-2.5 md:px-5">
                        <div className="flex min-w-0 items-center gap-3">
                          <UserAvatar user={p} size="md" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate font-medium">
                              {p.display_name}
                              {self ? <span className="text-xs font-normal text-muted-foreground">(you)</span> : null}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">{p.email}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Tooltip>
                          <TooltipTrigger asChild><span>{roleBadge(p.workspace_role, roleName(p.role_id))}</span></TooltipTrigger>
                          <TooltipContent>{wsRoles.find((r) => r.id === p.role_id)?.description || ROLE_HINT[p.workspace_role]}</TooltipContent>
                        </Tooltip>
                        {p.workspace_role === "member" && p.project_access === "selected" ? (
                          <span className="mt-0.5 block text-xs whitespace-nowrap text-muted-foreground">Selected projects</span>
                        ) : null}
                      </td>
                      <td className="hidden px-3 py-2.5 sm:table-cell">
                        {p.mfa_enabled ? (
                          <span className="inline-flex items-center gap-1 text-xs text-success"><ShieldCheck className="size-3.5" /> On</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><ShieldOff className="size-3.5" /> Off</span>
                        )}
                      </td>
                      <td className="hidden px-3 py-2.5 text-xs whitespace-nowrap text-muted-foreground md:table-cell" title={p.last_sign_in_at ?? undefined}>
                        {p.deactivated_at ? <Badge variant="secondary" className="font-normal">Deactivated</Badge> : timeAgo(p.last_sign_in_at)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {!self && canEditOwner ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <PendingButton variant="ghost" size="icon-sm" pending={personBusy(p.user_id)} aria-label={`Actions for ${p.display_name}`}><MoreHorizontal /></PendingButton>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-56">
                              {!p.deactivated_at ? (
                                <>
                                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Workspace role</DropdownMenuLabel>
                                  <DropdownMenuRadioGroup value={p.role_id ?? ""} onValueChange={(v) => v !== p.role_id && update.mutate({ p, body: { role_id: v } })}>
                                    {wsRoles.filter((r) => r.base !== "owner").map((r) => (
                                      <DropdownMenuRadioItem key={r.id} value={r.id} disabled={p.workspace_role === "owner" && !iAmOwner}>{r.name}</DropdownMenuRadioItem>
                                    ))}
                                  </DropdownMenuRadioGroup>
                                  {p.workspace_role === "member" ? (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem onSelect={() => setAccessFor(p)}><FolderKanban /> Project access…</DropdownMenuItem>
                                    </>
                                  ) : null}
                                  {iAmOwner && p.workspace_role !== "guest" && p.workspace_role !== "owner" ? (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem onSelect={() => setTransferTo(p)}><Crown /> Transfer ownership…</DropdownMenuItem>
                                    </>
                                  ) : null}
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem variant="destructive" onSelect={() => setDeactivate(p)}><UserMinus /> Deactivate</DropdownMenuItem>
                                </>
                              ) : (
                                <DropdownMenuItem onSelect={() => update.mutate({ p, body: { deactivated: false } })}><UserCheck /> Reactivate</DropdownMenuItem>
                              )}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
        {!isLoading && rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">{q ? "No one matches that search." : filter === "deactivated" ? "No deactivated people." : "No people yet."}</p>
        ) : null}
      </div>

      <ProjectAccessDialog person={accessFor} onOpenChange={(o) => !o && setAccessFor(null)} />
      <AlertDialog open={!!deactivate} onOpenChange={(o) => !o && setDeactivate(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate {deactivate?.display_name}?</AlertDialogTitle>
            <AlertDialogDescription>
              They are signed out of Workloop and can&apos;t sign in again. Their tickets, comments and history stay. You can reactivate them later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => deactivate && update.mutate({ p: deactivate, body: { deactivated: true } })}>Deactivate</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!transferTo} onOpenChange={(o) => !o && setTransferTo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Make {transferTo?.display_name} the owner?</AlertDialogTitle>
            <AlertDialogDescription>
              They get full control, including the two-step rule and ownership. You stay in the workspace as an admin. Only they can give ownership back.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => transferTo && transfer.mutate(transferTo)}>Transfer ownership</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function InvitesList({ onInvite }: { onInvite: () => void }) {
  const { data: invites, isLoading } = useInvites();
  const { data: people = [] } = usePeople();
  const { data: projects = [] } = useProjects();
  const qc = useQueryClient();
  const revoke = useMutation({
    mutationFn: (i: Invite) => del(`/invites/${i.id}`),
    onSuccess: () => toast.success("Invite revoked", { description: "The link no longer works." }),
    onError: (e) => toast.error(errorText(e, "Couldn't revoke the invite")),
    onSettled: () => qc.invalidateQueries({ queryKey: sk.invites }),
  });
  const nameOf = (id: string | null) => people.find((p) => p.user_id === id)?.display_name ?? "someone";
  const pending = (invites ?? []).filter((i) => i.status === "pending");
  const past = (invites ?? []).filter((i) => i.status !== "pending").slice(0, 10);

  return (
    <Section icon={<Link2 />} tone="blue" title="Invite links" description="Invite links work once and expire after 7 days. Share a link privately or send invitations through the workspace email connection.">
      {isLoading ? (
        <div className="space-y-2 py-4"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
      ) : pending.length === 0 && past.length === 0 ? (
        <Empty className="py-8 md:py-10">
          <EmptyHeader>
            <EmptyMedia variant="icon"><Link2 /></EmptyMedia>
            <EmptyTitle>No invites yet</EmptyTitle>
            <EmptyDescription>Create a link with a role and send it to a teammate.</EmptyDescription>
          </EmptyHeader>
          <Button size="sm" variant="outline" onClick={onInvite}><UserPlus /> Invite people</Button>
        </Empty>
      ) : (
        <ul className="divide-y">
          {[...pending, ...past].map((i) => {
            const guestProjects = i.project_ids.map((id) => projects.find((p) => p.id === id)?.key).filter(Boolean);
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-3">
                <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground", i.status !== "pending" && "opacity-60")}><Link2 className="size-4" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="truncate font-medium">{i.email ?? "Anyone with the link"}</span>
                    {roleBadge(i.role)}
                    {guestProjects.length ? <span className="text-xs text-muted-foreground">{guestProjects.join(", ")} · {i.project_role}</span> : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {i.status === "pending" && <>Created by {nameOf(i.created_by)} {timeAgo(i.created_at).toLowerCase()} · expires {new Date(i.expires_at).toLocaleDateString()}</>}
                    {i.status === "accepted" && <>Joined as {nameOf(i.accepted_by)} · {timeAgo(i.accepted_at).toLowerCase()}</>}
                    {i.status === "revoked" && <>Revoked {timeAgo(i.revoked_at).toLowerCase()}</>}
                    {i.status === "expired" && <>Expired {new Date(i.expires_at).toLocaleDateString()}</>}
                  </p>
                </div>
                {i.status === "pending" ? (
                  <PendingButton variant="ghost" size="sm" className="text-muted-foreground" onClick={() => revoke.mutate(i)} pending={revoke.isPending && revoke.variables?.id === i.id}>
                    <X /> Revoke
                  </PendingButton>
                ) : (
                  <Badge variant="secondary" className="font-normal capitalize">{i.status}</Badge>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
