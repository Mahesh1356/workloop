"use client";

import { useMemo, useState } from "react";
import { Globe, Lock, Trash2, UserPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { UserAvatar } from "@/components/common/user-avatar";
import { useMe, usePeople } from "@/lib/client/hooks";
import { ROLE_META } from "../constants";
import { PersonPicker, TeamAvatar } from "../form-bits";
import { useProjectMutation, useTeamsOptional, type ProjectDetail, type ProjectMember, type ProjectRole } from "../hooks";
import { ReadOnlyNote, SectionTitle } from "./bits";
import { rolesOf, useRoles } from "@/components/settings/roles-hooks";
import type { Role } from "@/lib/shared/permissions";

function RoleSelect({ value, onChange, disabled, roles }: { value: string; onChange: (id: string) => void; disabled?: boolean; roles: Role[] }) {
  return (
    <Select value={value} onValueChange={onChange} disabled={disabled}>
      <SelectTrigger size="sm" className="w-36"><SelectValue placeholder="Role" /></SelectTrigger>
      <SelectContent align="end">
        {roles.map((r) => (
          <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function MembersTab({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const admin = detail.my_role === "admin" && (detail.my_permissions ?? []).includes("project.members");
  const { data: roleData } = useRoles();
  const projectRoles = rolesOf(roleData, "project");
  const roleById = (id: string | null) => projectRoles.find((r) => r.id === id);
  const { data: me } = useMe();
  const { data: people = [] } = usePeople();
  const { data: teams = [] } = useTeamsOptional();
  const [mode, setMode] = useState<"person" | "team">("person");
  const [pick, setPick] = useState<string | null>(null);
  const [roleId, setRoleId] = useState<string>("");
  const newRole = roleById(roleId) ?? projectRoles.find((r) => r.key === "developer");

  const memberUserIds = useMemo(() => new Set(detail.members.map((m) => m.user_id).filter(Boolean)), [detail.members]);
  const memberTeamIds = useMemo(() => new Set(detail.members.map((m) => m.team_id).filter(Boolean)), [detail.members]);
  const candidates = people.filter((x) => !memberUserIds.has(x.user_id));
  const teamCandidates = teams.filter((t) => !memberTeamIds.has(t.id));
  const adminCount = detail.members.filter((m) => m.role === "admin").length;

  const add = useProjectMutation<{ user_id?: string; team_id?: string; role_id?: string }>(p.key, (b) => ({ method: "post", path: "/members", body: b }), { success: "Added to the project" });
  const update = useProjectMutation<{ m: ProjectMember; role_id: string }>(p.key, ({ m, role_id }) => ({ method: "patch", path: `/members/${m.id}`, body: { version: m.version, role_id } }), { success: "Role updated" });
  const remove = useProjectMutation<ProjectMember>(p.key, (m) => ({ method: "del", path: `/members/${m.id}` }), { success: "Removed from the project" });

  const submit = () => {
    if (!pick) return;
    const role_id = newRole?.id;
    add.mutate(mode === "person" ? { user_id: pick, role_id } : { team_id: pick, role_id }, { onSuccess: () => setPick(null) });
  };

  return (
    <div className="space-y-6">
      {!admin ? <ReadOnlyNote /> : null}
      <div className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3 text-sm">
        {p.visibility === "workspace" ? <Globe className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
        <p className="text-muted-foreground">
          {p.visibility === "workspace"
            ? "Everyone in the workspace (except guests) can see this project and work in it as a Member. Add people here to make them admins or viewers, or to give a guest access."
            : "This project is private. Only the people and teams below can see it. Workspace admins can always manage it."}
        </p>
      </div>

      {admin ? (
        <section className="rounded-xl border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold"><UserPlus className="size-4" /> Add to project</h3>
            {teams.length ? (
              <Tabs value={mode} onValueChange={(v) => { setMode(v as "person" | "team"); setPick(null); }}>
                <TabsList className="h-8">
                  <TabsTrigger value="person" className="text-xs">Person</TabsTrigger>
                  <TabsTrigger value="team" className="text-xs">Team</TabsTrigger>
                </TabsList>
              </Tabs>
            ) : null}
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="min-w-0 flex-1">
              {mode === "person" ? (
                <PersonPicker people={candidates} value={pick} onChange={setPick} placeholder={candidates.length ? "Search people…" : "Everyone is already added"} disabled={!candidates.length} />
              ) : (
                <Select value={pick ?? ""} onValueChange={setPick}>
                  <SelectTrigger className="w-full"><SelectValue placeholder={teamCandidates.length ? "Choose a team" : "All teams are added"} /></SelectTrigger>
                  <SelectContent>
                    {teamCandidates.map((t) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              )}
            </div>
            <div className="flex gap-2">
              <RoleSelect value={newRole?.id ?? ""} onChange={setRoleId} roles={projectRoles} />
              <PendingButton onClick={submit} disabled={!pick} pending={add.isPending} className="flex-1 sm:flex-none">
                Add
              </PendingButton>
            </div>
          </div>
          {newRole ? <p className="mt-2 text-xs text-muted-foreground">{newRole.name}: {newRole.description || ROLE_META[newRole.base as ProjectRole]?.hint}</p> : null}
        </section>
      ) : null}

      <section>
        <SectionTitle title="People and teams" description={`${detail.members.length} with explicit access`} />
        <ul className="divide-y rounded-xl border bg-card">
          {detail.members.map((m) => {
            const lastAdmin = m.role === "admin" && adminCount <= 1;
            const isMe = m.user_id === me?.user.user_id;
            const roleSaving = update.pendingVars.some((v) => v.m.id === m.id);
            const removing = remove.pendingVars.some((x) => x.id === m.id);
            return (
              <li key={m.id} {...pendingProps(roleSaving || removing)} className={cn("flex items-center gap-3 px-3 py-2.5 sm:px-4", pendingClass(removing))}>
                {m.user ? <UserAvatar user={m.user} size="md" /> : <TeamAvatar className="size-8" />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{m.user?.display_name ?? m.team?.name}</span>
                    {isMe ? <span className="text-xs font-normal text-muted-foreground">(you)</span> : null}
                    {m.user?.workspace_role === "guest" ? <Badge variant="outline" className="h-4 px-1 text-[10px]">Guest</Badge> : null}
                    {m.user?.deactivated ? <Badge variant="outline" className="h-4 px-1 text-[10px]">Deactivated</Badge> : null}
                  </div>
                  <div className="truncate text-xs text-muted-foreground">
                    {m.user ? m.user.email : `Team · ${m.team?.member_count ?? 0} people`}
                  </div>
                </div>
                {admin ? (
                  <>
                    <PendingDot show={roleSaving} />
                    <RoleSelect
                      roles={lastAdmin ? projectRoles.filter((r) => r.base === "admin") : projectRoles}
                      value={roleSaving ? update.pendingVars.find((v) => v.m.id === m.id)!.role_id : (m.role_id ?? "")}
                      disabled={roleSaving || removing}
                      onChange={(id) => id !== m.role_id && update.mutate({ m, role_id: id })}
                    />
                    <PendingButton
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground hover:text-destructive"
                      pending={removing}
                      disabled={lastAdmin}
                      title={lastAdmin ? "A project needs at least one admin" : "Remove"}
                      aria-label="Remove from project"
                      onClick={() => remove.mutate(m)}
                    >
                      <Trash2 />
                    </PendingButton>
                  </>
                ) : (
                  <Badge variant="secondary">{roleById(m.role_id)?.name ?? ROLE_META[m.role].label}</Badge>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
