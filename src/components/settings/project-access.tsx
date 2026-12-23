"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FolderKanban, FolderCheck, Lock } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChoiceCards } from "@/components/projects/form-bits";
import { ProjectIcon } from "@/components/common/item-meta";
import { PendingButton } from "@/components/common/pending-button";
import { get, put } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import { rolesOf, useRoles } from "./roles-hooks";
import { sk, type AdminPerson } from "./hooks";

export type ProjectAccess = "all" | "selected";

type PickProject = { id: string; key: string; name: string; visibility?: string; color?: string | null; icon?: string | null; locked?: boolean; lockedNote?: string };

export const ACCESS_OPTIONS = [
  { value: "all" as const, title: "All projects", description: "Every workspace project, including ones created later. Private projects still need adding.", icon: <FolderKanban /> },
  { value: "selected" as const, title: "Selected projects", description: "Only the projects you pick. New projects stay hidden until someone adds them.", icon: <FolderCheck /> },
];

/** The project access choice, used when inviting a member and on a person's project access. */
export function ProjectAccessFields({
  access,
  onAccess,
  projectIds,
  onProjectIds,
  projectRoleId,
  onProjectRoleId,
  projects,
}: {
  access: ProjectAccess;
  onAccess: (v: ProjectAccess) => void;
  projectIds: string[];
  onProjectIds: (ids: string[]) => void;
  projectRoleId: string;
  onProjectRoleId: (id: string) => void;
  projects: PickProject[];
}) {
  const { data: roleData } = useRoles();
  const projectRoles = rolesOf(roleData, "project").filter((r) => r.base !== "admin");
  const picked = projectRoles.find((r) => r.id === projectRoleId) ?? projectRoles.find((r) => r.key === "developer");
  return (
    <div className="space-y-3">
      <div className="space-y-2">
        <Label>Project access</Label>
        <ChoiceCards name="Project access" value={access} onChange={onAccess} options={ACCESS_OPTIONS} />
      </div>
      {access === "selected" ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label>Projects they can open</Label>
            <Select value={picked?.id ?? ""} onValueChange={onProjectRoleId}>
              <SelectTrigger size="sm" className="h-8 w-40" aria-label="Role on these projects"><SelectValue placeholder="Project role" /></SelectTrigger>
              <SelectContent>
                {projectRoles.map((r) => <SelectItem key={r.id} value={r.id}>As {r.name.toLowerCase()}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="max-h-56 divide-y overflow-y-auto rounded-lg border">
            {projects.length === 0 ? (
              <p className="px-3 py-4 text-center text-sm text-muted-foreground">No projects yet. Create one first.</p>
            ) : (
              projects.map((p) => {
                const checked = p.locked || projectIds.includes(p.id);
                return (
                  <label key={p.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent/50 has-[:disabled]:cursor-default">
                    <Checkbox
                      checked={checked}
                      disabled={p.locked}
                      onCheckedChange={(v) => onProjectIds(v ? [...projectIds, p.id] : projectIds.filter((x) => x !== p.id))}
                    />
                    <ProjectIcon project={p as never} className="size-5" />
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    {p.visibility === "private" ? <Lock className="size-3.5 text-muted-foreground" aria-label="Private" /> : null}
                    {p.lockedNote ? <span className="text-xs text-muted-foreground">{p.lockedNote}</span> : null}
                    <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
                  </label>
                );
              })
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            They join the projects you tick {picked ? `as ${picked.name.toLowerCase()}` : ""}. Teams they belong to can still give them more projects.
          </p>
        </div>
      ) : null}
    </div>
  );
}

type PersonProjects = {
  person: { user_id: string; workspace_role: string; project_access: ProjectAccess; version: number };
  projects: (PickProject & { added: boolean; role_name: string | null; project_admin: boolean })[];
};

/** People › Project access…: switch a member between all projects and selected projects. */
export function ProjectAccessDialog({ person, onOpenChange }: { person: AdminPerson | null; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={!!person} onOpenChange={onOpenChange}>
      <DialogContent className="p-0 sm:max-w-lg">{person ? <AccessForm person={person} onDone={() => onOpenChange(false)} /> : null}</DialogContent>
    </Dialog>
  );
}

function AccessForm({ person, onDone }: { person: AdminPerson; onDone: () => void }) {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["admin-people", person.user_id, "projects"],
    queryFn: ({ signal }) => get<PersonProjects>(`/admin/people/${person.user_id}/projects`, signal),
  });
  if (isLoading || !data) {
    return (
      <div className="space-y-3 p-5">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-28" />
      </div>
    );
  }
  return <AccessFormLoaded data={data} person={person} onDone={onDone} qc={qc} />;
}

function AccessFormLoaded({ data, person, onDone, qc }: { data: PersonProjects; person: AdminPerson; onDone: () => void; qc: ReturnType<typeof useQueryClient> }) {
  const [access, setAccess] = useState<ProjectAccess>(data.person.project_access);
  const [projectIds, setProjectIds] = useState<string[]>(data.projects.filter((p) => p.added && !p.project_admin).map((p) => p.id));
  const [projectRoleId, setProjectRoleId] = useState("");
  const save = useMutation({
    mutationFn: () =>
      put(`/admin/people/${person.user_id}/projects`, {
        version: data.person.version,
        project_access: access,
        project_ids: access === "selected" ? projectIds : [],
        project_role_id: projectRoleId || undefined,
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: sk.people });
      void qc.invalidateQueries({ queryKey: ["admin-people", person.user_id, "projects"] });
      toast.success(access === "all" ? `${person.display_name} can open all projects` : `${person.display_name} can open ${projectIds.length + data.projects.filter((p) => p.project_admin).length} selected projects`);
      onDone();
    },
    onError: (e) => toast.error(errorText(e, "Couldn't change project access")),
  });
  const projects = data.projects.map((p) => ({ ...p, locked: p.project_admin, lockedNote: p.project_admin ? "Project admin" : p.added && p.role_name ? p.role_name : undefined }));
  const ok = access === "all" || projectIds.length > 0 || projects.some((p) => p.locked);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ok) save.mutate();
      }}
    >
      <DialogHeader className="border-b px-5 py-4">
        <DialogTitle>Project access for {person.display_name}</DialogTitle>
        <DialogDescription>Choose which projects they can open. Their workspace role stays the same.</DialogDescription>
      </DialogHeader>
      <div className="px-5 py-5">
        <ProjectAccessFields
          access={access}
          onAccess={setAccess}
          projectIds={projectIds}
          onProjectIds={setProjectIds}
          projectRoleId={projectRoleId}
          onProjectRoleId={setProjectRoleId}
          projects={projects}
        />
        {!ok ? <p className="mt-2 text-xs text-muted-foreground">Pick at least one project.</p> : null}
      </div>
      <DialogFooter className="border-t px-5 py-3">
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        <PendingButton type="submit" disabled={!ok} pending={save.isPending}>Save</PendingButton>
      </DialogFooter>
    </form>
  );
}
