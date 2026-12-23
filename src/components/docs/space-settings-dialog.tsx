"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Trash2, UserPlus, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NotificationChannels } from "@/components/integrations/notification-channels";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { errorText, startActionToast } from "@/lib/client/action-toast";
import { UserAvatar } from "@/components/common/user-avatar";
import { ChoiceCards, PersonPicker, TeamAvatar } from "@/components/projects/form-bits";
import { useTeamsOptional } from "@/components/projects/hooks";
import { del, patch, post } from "@/lib/client/api";
import { usePeople } from "@/lib/client/hooks";
import { docKeys, useInvalidateDocs } from "./hooks";
import { SPACE_VISIBILITY } from "./create-space-dialog";
import { SpaceIconPicker } from "./pickers";
import type { SpaceDetail, SpaceRole, Visibility } from "./types";

const ROLE_LABEL: Record<SpaceRole, string> = { admin: "Admin", member: "Editor", viewer: "Viewer" };
const ROLE_HINT: Record<SpaceRole, string> = {
  admin: "Edit, publish public links, manage access",
  member: "Create and edit pages",
  viewer: "Read only",
};

export function SpaceSettingsDialog({ detail, open, onOpenChange, initialTab = "general" }: { detail: SpaceDetail; open: boolean; onOpenChange: (v: boolean) => void; initialTab?: "general" | "members" | "notifications" }) {
  const isAdmin = detail.my_role === "admin";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] gap-0 overflow-y-auto p-0 sm:max-w-xl">
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle>Space settings</DialogTitle>
          <DialogDescription>{isAdmin ? "Name, visibility and who has access." : "Only space admins can change these settings."}</DialogDescription>
        </DialogHeader>
        <Tabs defaultValue={initialTab} className="gap-0">
          <TabsList className="mx-5 mt-4">
            <TabsTrigger value="general">General</TabsTrigger>
            <TabsTrigger value="members">Members ({detail.members.length})</TabsTrigger>
            {isAdmin ? <TabsTrigger value="notifications">Notifications</TabsTrigger> : null}
          </TabsList>
          <TabsContent value="general" className="px-5 py-4">
            <GeneralTab key={detail.space.version} detail={detail} disabled={!isAdmin} onDone={() => onOpenChange(false)} />
          </TabsContent>
          <TabsContent value="members" className="px-5 py-4">
            <MembersTab detail={detail} canManage={isAdmin} />
          </TabsContent>
          {isAdmin ? (
            <TabsContent value="notifications" className="px-5 py-4">
              <NotificationChannels scope={{ space: detail.space.id }} embedded />
            </TabsContent>
          ) : null}
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}

function GeneralTab({ detail, disabled, onDone }: { detail: SpaceDetail; disabled: boolean; onDone: () => void }) {
  const s = detail.space;
  const router = useRouter();
  const invalidate = useInvalidateDocs();
  const [name, setName] = useState(s.name);
  const [description, setDescription] = useState(s.description ?? "");
  const [icon, setIcon] = useState<string | null>(s.icon);
  const [visibility, setVisibility] = useState<Visibility>(s.visibility);
  const dirty = name.trim() !== s.name || (description.trim() || null) !== (s.description ?? null) || icon !== s.icon || visibility !== s.visibility;

  const save = useMutation({
    mutationFn: () => patch(`/spaces/${s.id}`, { version: s.version, name: name.trim(), description: description.trim() || null, icon, visibility }),
    onSuccess: () => {
      invalidate(s.id);
      toast.success("Space updated");
    },
    onError: (e) => {
      invalidate(s.id);
      toast.error(errorText(e, "Couldn't save the space"));
    },
  });
  const archive = useMutation({
    mutationFn: (archived: boolean) => post(`/spaces/${s.id}/archive`, { archived }),
    onSuccess: (_r, archived) => {
      invalidate(s.id);
      toast.success(archived ? "Space archived. It's hidden from the sidebar." : "Space is back in the sidebar");
    },
    onError: (e, archived) => toast.error(errorText(e, archived ? "Couldn't archive the space" : "Couldn't unarchive the space")),
  });
  const trash = useMutation({
    mutationFn: () => del(`/spaces/${s.id}`),
    onMutate: () => ({ t: startActionToast("Moving the space to the trash…") }),
    onSuccess: (_r, _v, ctx) => {
      invalidate(s.id);
      (ctx?.t ?? startActionToast()).success("Space moved to the trash", { description: "Admins can restore it from Docs for 30 days." });
      onDone();
      router.push("/docs");
    },
    onError: (e, _v, ctx) => (ctx?.t ?? startActionToast()).error(e, "Couldn't move the space to the trash"),
  });

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && name.trim()) save.mutate();
      }}
    >
      <div className="flex items-start gap-3">
        <SpaceIconPicker id={s.id} value={icon} onChange={setIcon} disabled={disabled} />
        <div className="min-w-0 flex-1 space-y-1.5">
          <Label htmlFor="ss-name">Name</Label>
          <Input id="ss-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} disabled={disabled} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="ss-desc">Description</Label>
        <Textarea id="ss-desc" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} disabled={disabled} placeholder="What lives in this space?" />
      </div>
      <div className="space-y-2">
        <Label>Who can see it?</Label>
        <ChoiceCards name="Visibility" value={visibility} onChange={setVisibility} options={SPACE_VISIBILITY} disabled={disabled} />
      </div>
      {!disabled ? (
        <div className="flex justify-end">
          <Button type="submit" disabled={!dirty || !name.trim() || save.isPending}>
            {save.isPending ? <ButtonSpinner /> : null} Save changes
          </Button>
        </div>
      ) : null}
      {!disabled ? (
        <div className="space-y-2 rounded-lg border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-medium">{s.archived_at ? "Unarchive space" : "Archive space"}</div>
              <div className="text-xs text-muted-foreground">{s.archived_at ? "Show it in the sidebar again." : "Hide it from the sidebar. Pages stay readable and editable."}</div>
            </div>
            <PendingButton type="button" variant="outline" size="sm" onClick={() => archive.mutate(!s.archived_at)} pending={archive.isPending}>
              {s.archived_at ? <ArchiveRestore /> : <Archive />} {s.archived_at ? "Unarchive" : "Archive"}
            </PendingButton>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-2">
            <div className="min-w-0">
              <div className="text-sm font-medium text-destructive">Move to trash</div>
              <div className="text-xs text-muted-foreground">The space and its pages can be restored for 30 days.</div>
            </div>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <PendingButton type="button" variant="outline" size="sm" className="text-destructive hover:text-destructive" pending={trash.isPending}><Trash2 /> Move to trash</PendingButton>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Move “{s.name}” to the trash?</AlertDialogTitle>
                  <AlertDialogDescription>Nobody can open its pages until an admin restores it. Public links stop working.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => trash.mutate()}>Move to trash</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>
      ) : null}
    </form>
  );
}

function MembersTab({ detail, canManage }: { detail: SpaceDetail; canManage: boolean }) {
  const qc = useQueryClient();
  const sid = detail.space.id;
  const { data: people = [] } = usePeople();
  const { data: teams = [] } = useTeamsOptional();
  const [pick, setPick] = useState<string | null>(null);
  const [role, setRole] = useState<SpaceRole>("member");
  const refresh = () => qc.invalidateQueries({ queryKey: docKeys.space(sid) });
  const memberIds = new Set(detail.members.map((m) => m.user_id ?? `team:${m.team_id}`));
  const candidates = people.filter((p) => !memberIds.has(p.user_id));
  const teamCandidates = teams.filter((t) => !memberIds.has(`team:${t.id}`));

  const add = useMutation({
    mutationFn: (v: { user_id?: string; team_id?: string }) => post(`/spaces/${sid}/members`, { ...v, role }),
    onSuccess: () => {
      setPick(null);
      void refresh();
      toast.success("Added to the space");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't add to the space")),
  });
  const change = useMutation({
    mutationFn: (v: { id: string; role: SpaceRole; version: number }) => patch(`/spaces/${sid}/members/${v.id}`, { role: v.role, version: v.version }),
    onSuccess: async (_r, v) => {
      toast.success(`Role changed to ${ROLE_LABEL[v.role]}`);
      await refresh();
    },
    onError: (e) => {
      void refresh();
      toast.error(errorText(e, "Couldn't change the role"));
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/spaces/${sid}/members/${id}`),
    onSuccess: async () => {
      toast.success("Removed from the space");
      await refresh();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't remove from the space")),
  });

  return (
    <div className="space-y-4">
      {detail.space.visibility === "workspace" ? (
        <p className="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
          Every workspace member can edit pages here. Add people to give them admin or viewer roles, or to let guests in.
        </p>
      ) : null}
      {canManage ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="min-w-0 flex-1">
            <PersonPicker people={candidates} value={pick} onChange={setPick} placeholder="Add a person…" />
          </div>
          <Select value={role} onValueChange={(v) => setRole(v as SpaceRole)}>
            <SelectTrigger className="sm:w-32"><SelectValue /></SelectTrigger>
            <SelectContent>
              {(["admin", "member", "viewer"] as const).map((r) => (
                <SelectItem key={r} value={r}>{ROLE_LABEL[r]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <PendingButton type="button" disabled={!pick} pending={add.isPending && !!add.variables?.user_id} onClick={() => pick && add.mutate({ user_id: pick })}>
            <UserPlus /> Add
          </PendingButton>
        </div>
      ) : null}
      {canManage && teamCandidates.length ? (
        <div className="flex flex-wrap gap-1.5">
          <span className="self-center text-xs text-muted-foreground">Add a team:</span>
          {teamCandidates.slice(0, 8).map((t) => (
            <PendingButton key={t.id} type="button" variant="outline" size="sm" className="h-7" pending={add.isPending && add.variables?.team_id === t.id} onClick={() => add.mutate({ team_id: t.id })}>
              {t.name}
            </PendingButton>
          ))}
        </div>
      ) : null}
      <ul className="divide-y rounded-lg border">
        {detail.members.map((m) => {
          const roleSaving = change.isPending && change.variables?.id === m.id;
          const removing = remove.isPending && remove.variables === m.id;
          return (
          <li key={m.id} {...pendingProps(roleSaving || removing)} className={cn("flex items-center gap-3 px-3 py-2", pendingClass(removing))}>
            {m.user ? <UserAvatar user={m.user} size="md" /> : <TeamAvatar className="size-8" />}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{m.user?.display_name ?? m.team?.name ?? "Unknown"}</div>
              <div className="truncate text-xs text-muted-foreground">{m.user ? m.user.email : "Team"}{m.user?.workspace_role === "guest" ? " · Guest" : ""}</div>
            </div>
            {canManage ? (
              <>
                <PendingDot show={roleSaving} />
                <Select value={roleSaving ? change.variables!.role : m.role} disabled={roleSaving || removing} onValueChange={(v) => change.mutate({ id: m.id, role: v as SpaceRole, version: m.version })}>
                  <SelectTrigger size="sm" className="w-28" aria-label="Role"><SelectValue /></SelectTrigger>
                  <SelectContent align="end">
                    {(["admin", "member", "viewer"] as const).map((r) => (
                      <SelectItem key={r} value={r}>
                        <span className="flex flex-col">
                          <span>{ROLE_LABEL[r]}</span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <PendingButton type="button" variant="ghost" size="icon" className="size-8 text-muted-foreground" aria-label="Remove" pending={removing} onClick={() => remove.mutate(m.id)}>
                  <X />
                </PendingButton>
              </>
            ) : (
              <span className="text-xs text-muted-foreground" title={ROLE_HINT[m.role]}>{ROLE_LABEL[m.role]}</span>
            )}
          </li>
          );
        })}
        {detail.members.length === 0 ? <li className="px-3 py-6 text-center text-sm text-muted-foreground">No one added yet.</li> : null}
      </ul>
      <dl className="grid gap-1 text-xs text-muted-foreground sm:grid-cols-3">
        {(["admin", "member", "viewer"] as const).map((r) => (
          <div key={r}><dt className="font-medium text-foreground">{ROLE_LABEL[r]}</dt><dd>{ROLE_HINT[r]}</dd></div>
        ))}
      </dl>
    </div>
  );
}
