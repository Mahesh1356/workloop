"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy, Lock, MoreHorizontal, Pencil, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { del, patch, post } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import { qk, useMe } from "@/lib/client/hooks";
import { BASE_HINT, BASE_LABEL, type PermissionInfo, type Role, type RoleScope } from "@/lib/shared/permissions";
import { cn } from "@/lib/utils";
import { AdminOnly, Section, SettingsPage } from "./settings-nav";
import { can, rolesKey, rolesOf, useRoles, type RolesResponse } from "./roles-hooks";

const SCOPES: { id: RoleScope; label: string; description: string }[] = [
  { id: "workspace", label: "Workspace roles", description: "What each person can do across the workspace. Everyone has one." },
  { id: "project", label: "Project roles", description: "What people and teams can do inside a project they're added to." },
];

export function RolesSettings() {
  const { data: me } = useMe();
  const { data, isLoading } = useRoles();
  const [scope, setScope] = useState<RoleScope>("workspace");
  const [editing, setEditing] = useState<{ role: Role | null; scope: RoleScope; copyOf?: Role } | null>(null);
  const [deleting, setDeleting] = useState<Role | null>(null);
  if (me && !can(me, "people.manage")) return <AdminOnly />;
  const current = SCOPES.find((s) => s.id === scope)!;
  const roles = byLevel(rolesOf(data, scope));

  return (
    <SettingsPage
      title="Roles"
      description="Default roles match how most teams work. Edit them, or make your own with exactly the permissions you want."
      actions={<Button size="sm" disabled={!data} onClick={() => setEditing({ role: null, scope })}><Plus /> New {scope} role</Button>}
    >
      <div className="seg w-fit" role="tablist">
        {SCOPES.map((s) => (
          <button
            key={s.id}
            role="tab"
            aria-selected={scope === s.id}
            onClick={() => setScope(s.id)}
            className="seg-item"
          >
            {s.label}
          </button>
        ))}
      </div>

      <Section title={current.label} description={current.description}>
        <ul className="divide-y">
          {isLoading
            ? Array.from({ length: 4 }).map((_, i) => (
                <li key={i} className="flex items-center gap-3 py-3"><Skeleton className="h-4 w-32" /><Skeleton className="h-4 w-64" /></li>
              ))
            : roles.map((r) => (
                <RoleRow
                  key={r.id}
                  role={r}
                  usage={data?.usage?.[r.id]}
                  catalog={scope === "workspace" ? data!.catalog.workspace : data!.catalog.project}
                  onEdit={() => setEditing({ role: r, scope })}
                  onDuplicate={() => setEditing({ role: null, scope, copyOf: r })}
                  onDelete={() => setDeleting(r)}
                />
              ))}
        </ul>
      </Section>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Each role has an access level and a set of permissions. Permissions can only narrow what the level allows, so a
        custom role never gives more than its level. The same rules apply in the app, the API and AI tokens.
        {scope === "project" ? " Workspace members on a project open to everyone get the Developer role unless you add them with another one." : ""}
      </p>

      {editing && data ? <RoleDialog key={editing.role?.id ?? editing.copyOf?.id ?? "new"} {...editing} data={data} onClose={() => setEditing(null)} /> : null}
      {deleting && data ? <DeleteRoleDialog role={deleting} data={data} onClose={() => setDeleting(null)} /> : null}
    </SettingsPage>
  );
}

const LEVEL_RANK: Record<string, number> = { owner: 0, admin: 1, member: 2, guest: 3, viewer: 3 };
/** Highest level first; within a level the default role first, then A–Z. */
function byLevel<T extends { base: string; is_system: boolean; name: string }>(roles: T[]): T[] {
  return [...roles].sort((a, b) =>
    (LEVEL_RANK[a.base] ?? 9) - (LEVEL_RANK[b.base] ?? 9) || Number(b.is_system) - Number(a.is_system) || a.name.localeCompare(b.name));
}

/** One colour per access level, so roles of the same level read as a family. Guest and Viewer stay grey. */
const LEVEL_TONE: Record<string, string> = { owner: "var(--tone-yellow)", admin: "var(--tone-violet)", member: "var(--tone-blue)" };
function levelTint(base: string): CSSProperties | undefined {
  const tone = LEVEL_TONE[base];
  return tone ? ({ "--tint": tone } as CSSProperties) : undefined;
}

function RoleRow({ role, usage, catalog, onEdit, onDuplicate, onDelete }: {
  role: Role;
  usage?: { people: number; members: number; invites: number };
  catalog: PermissionInfo[];
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const locked = role.scope === "workspace" && role.key === "owner";
  const count = role.scope === "workspace" ? usage?.people : usage?.members;
  const labels = catalog.filter((p) => role.permissions.includes(p.key)).map((p) => p.label);
  return (
    <li className="flex items-start gap-3 py-3">
      <span className="tint mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border" style={levelTint(role.base)}>
        {locked ? <Lock className="size-4" /> : <ShieldCheck className="size-4" />}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{role.name}</span>
          <Badge variant="outline" className="tint font-normal" style={levelTint(role.base)}>{BASE_LABEL[role.base]} level</Badge>
          {role.is_system ? <Badge variant="secondary" className="font-normal">Default</Badge> : null}
        </div>
        {role.description ? <p className="mt-0.5 text-ui text-muted-foreground">{role.description}</p> : null}
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground/80">{labels.length ? labels.join(" · ") : "Read only"}</p>
      </div>
      <span className="hidden shrink-0 pt-1 text-xs text-muted-foreground tabular-nums sm:block">
        {count === undefined ? null : `${count} ${role.scope === "workspace" ? (count === 1 ? "person" : "people") : count === 1 ? "member" : "members"}`}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${role.name}`}><MoreHorizontal /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={onEdit} disabled={locked}><Pencil /> Edit</DropdownMenuItem>
          <DropdownMenuItem onSelect={onDuplicate} disabled={locked}><Copy /> Duplicate</DropdownMenuItem>
          {!role.is_system ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}><Trash2 /> Delete</DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function RoleDialog({ role, scope, copyOf, data, onClose }: { role: Role | null; scope: RoleScope; copyOf?: Role; data: RolesResponse; onClose: () => void }) {
  const qc = useQueryClient();
  const from = role ?? copyOf;
  const [name, setName] = useState(role?.name ?? (copyOf ? `${copyOf.name} copy` : ""));
  const [description, setDescription] = useState(from?.description ?? "");
  const [base, setBase] = useState(from?.base === "owner" ? "admin" : (from?.base ?? "member"));
  const [perms, setPerms] = useState<string[]>(from?.permissions ?? (scope === "workspace" ? data.catalog.allowed.workspace.member : data.catalog.allowed.project.member));
  const catalog = scope === "workspace" ? data.catalog.workspace : data.catalog.project;
  const allowed = (scope === "workspace" ? data.catalog.allowed.workspace : data.catalog.allowed.project)[base] ?? [];
  const bases = scope === "workspace" ? ["admin", "member", "guest"] : ["admin", "member", "viewer"];
  const areas = useMemo(() => [...new Set(catalog.map((p) => p.area))], [catalog]);
  const kept = perms.filter((p) => allowed.includes(p));

  const save = useMutation({
    mutationFn: () =>
      role
        ? patch(`/roles/${role.id}`, { version: role.version, name, description, ...(role.is_system ? {} : { base }), permissions: kept })
        : post("/roles", { scope, name, description, base, permissions: kept }),
    onSuccess: () => {
      toast.success(role ? `${name.trim()} saved` : `${name.trim()} created`);
      void qc.invalidateQueries({ queryKey: rolesKey });
      void qc.invalidateQueries({ queryKey: qk.me });
      onClose();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't save the role")),
  });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90svh] gap-0 overflow-y-auto p-0 sm:max-w-lg">
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate(); }}>
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle>{role ? `Edit ${role.name}` : `New ${scope} role`}</DialogTitle>
            <DialogDescription>{scope === "workspace" ? "Applies to the people you give it to, across the workspace." : "Applies inside each project where you give it to a person or team."}</DialogDescription>
          </DialogHeader>
          <div className="space-y-5 px-5 py-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="role-name">Name</Label>
                <Input id="role-name" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder={scope === "workspace" ? "e.g. Team lead" : "e.g. QA"} autoFocus />
              </div>
              <div className="space-y-1.5">
                <Label>Access level</Label>
                <Select value={base} onValueChange={setBase} disabled={!!role?.is_system}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {bases.map((b) => (
                      <SelectItem key={b} value={b}>{BASE_LABEL[b]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="-mt-3 text-xs text-muted-foreground">
              {BASE_HINT[scope][base]}{role?.is_system ? " Default roles keep their level; duplicate one to change it." : ""}
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="role-desc">Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
              <Textarea id="role-desc" value={description} maxLength={300} rows={2} onChange={(e) => setDescription(e.target.value)} />
            </div>
            <div className="space-y-4">
              {areas.map((area) => (
                <fieldset key={area} className="space-y-1">
                  <legend className="mb-1 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">{area}</legend>
                  {catalog.filter((p) => p.area === area).map((p) => {
                    const ok = allowed.includes(p.key);
                    return (
                      <label key={p.key} className={cn("flex cursor-pointer items-start gap-3 rounded-md px-2 py-1.5 hover:bg-accent/50", !ok && "cursor-not-allowed opacity-50 hover:bg-transparent")}>
                        <Checkbox
                          className="mt-0.5"
                          disabled={!ok}
                          checked={ok && perms.includes(p.key)}
                          onCheckedChange={(v) => setPerms((cur) => (v ? [...new Set([...cur, p.key])] : cur.filter((x) => x !== p.key)))}
                        />
                        <span className="min-w-0">
                          <span className="block text-sm">{p.label}</span>
                          {p.hint || !ok ? <span className="block text-xs text-muted-foreground">{!ok ? `Needs the ${scope === "workspace" ? "Admin" : base === "viewer" ? "Member" : "Admin"} level` : p.hint}</span> : null}
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              ))}
            </div>
          </div>
          <DialogFooter className="border-t px-5 py-3">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || !name.trim()}>{save.isPending ? <ButtonSpinner /> : null} {role ? "Save role" : "Create role"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function DeleteRoleDialog({ role, data, onClose }: { role: Role; data: RolesResponse; onClose: () => void }) {
  const qc = useQueryClient();
  const usage = data.usage?.[role.id];
  const used = (role.scope === "workspace" ? usage?.people : usage?.members) ?? 0;
  const others = rolesOf(data, role.scope).filter((r) => r.id !== role.id && !(r.scope === "workspace" && r.key === "owner"));
  const fallback = others.find((r) => r.is_system && r.base === role.base) ?? others[0];
  const [replace, setReplace] = useState(fallback?.id ?? "");
  const remove = useMutation({
    mutationFn: () => del(`/roles/${role.id}${replace ? `?replace_with=${replace}` : ""}`),
    onSuccess: () => {
      toast.success(`${role.name} deleted`);
      void qc.invalidateQueries({ queryKey: rolesKey });
      onClose();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't delete the role")),
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete {role.name}?</DialogTitle>
          <DialogDescription>
            {used ? `${used} ${role.scope === "workspace" ? (used === 1 ? "person has" : "people have") : used === 1 ? "member has" : "members have"} this role. Pick the role they move to.` : "Nobody has this role."}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-1.5">
          <Label>Move them to</Label>
          <Select value={replace} onValueChange={setReplace}>
            <SelectTrigger className="w-full"><SelectValue placeholder="Pick a role" /></SelectTrigger>
            <SelectContent>
              {others.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <PendingButton variant="destructive" pending={remove.isPending} disabled={!replace} onClick={() => remove.mutate()}><Trash2 /> Delete role</PendingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
