"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { Check, Copy, Link2, ShieldCheck, User, UserRound } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChoiceCards } from "@/components/projects/form-bits";
import { ProjectIcon } from "@/components/common/item-meta";
import { post } from "@/lib/client/api";
import { useProjects } from "@/lib/client/hooks";
import { sk, type Invite } from "./hooks";

type Role = "member" | "admin" | "guest";

export const INVITE_ROLE_OPTIONS = [
  { value: "member" as const, title: "Member", description: "Creates projects and works in any workspace project.", icon: <User /> },
  { value: "admin" as const, title: "Admin", description: "Also manages people, teams and settings.", icon: <ShieldCheck /> },
  { value: "guest" as const, title: "Guest", description: "Sees only the projects you pick. Good for clients.", icon: <UserRound /> },
];

/** Copyable link box. */
export function CopyLink({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy. Select the link and copy it by hand.");
    }
  };
  return (
    <div className="flex items-center gap-2">
      <Input readOnly value={link} onFocus={(e) => e.currentTarget.select()} className="font-mono text-xs" aria-label="Invite link" />
      <Button type="button" variant={copied ? "secondary" : "default"} size="sm" onClick={copy} className="shrink-0">
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

/** Create a one-time invite link with a role (and project access for guests). */
export function useCreateInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { role: Role; email?: string | null; project_ids?: string[]; project_role?: "viewer" | "member" }) =>
      post<{ invite: Invite; link: string }>("/invites", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: sk.invites }),
    onError: (e) => toast.error(errorText(e, "Couldn't create the invite")),
  });
}

export function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] gap-0 overflow-y-auto p-0 sm:max-w-lg">
        {open ? <InviteForm onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function InviteForm({ onDone }: { onDone: () => void }) {
  const create = useCreateInvite();
  const { data: projects = [] } = useProjects();
  const [role, setRole] = useState<Role>("member");
  const [email, setEmail] = useState("");
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [projectRole, setProjectRole] = useState<"viewer" | "member">("viewer");
  const [link, setLink] = useState<string | null>(null);

  const emailOk = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const guestOk = role !== "guest" || projectIds.length > 0;

  if (link) {
    return (
      <>
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle className="flex items-center gap-2"><Link2 className="size-4" /> Invite link ready</DialogTitle>
          <DialogDescription>Send this link to your teammate. It works once and expires in 7 days.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 px-5 py-5">
          <CopyLink link={link} />
          <p className="text-xs text-muted-foreground">
            For security we only show this link now. If it gets lost, revoke it and create a new one.
          </p>
        </div>
        <DialogFooter className="border-t px-5 py-3">
          <Button variant="ghost" onClick={() => { setLink(null); setEmail(""); }}>Invite someone else</Button>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!emailOk || !guestOk) return;
        create.mutate(
          { role, email: email.trim() || null, project_ids: role === "guest" ? projectIds : [], project_role: projectRole },
          { onSuccess: (r) => setLink(r.link) },
        );
      }}
    >
      <DialogHeader className="border-b px-5 py-4">
        <DialogTitle>Invite people</DialogTitle>
        <DialogDescription>Create a one-time link with a role. Anyone with the link can join, so share it privately.</DialogDescription>
      </DialogHeader>
      <div className="space-y-5 px-5 py-5">
        <div className="space-y-2">
          <Label>Role</Label>
          <ChoiceCards name="Role" value={role} onChange={setRole} options={INVITE_ROLE_OPTIONS} className="sm:grid-cols-1" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="inv-email">Email <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <Input id="inv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" aria-invalid={!emailOk} />
          <p className="text-xs text-muted-foreground">If you add one, only that email can use the link.</p>
        </div>
        {role === "guest" ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Projects they can open</Label>
              <Select value={projectRole} onValueChange={(v) => setProjectRole(v as typeof projectRole)}>
                <SelectTrigger size="sm" className="h-8 w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="viewer">As viewer</SelectItem>
                  <SelectItem value="member">As member</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="max-h-48 divide-y overflow-y-auto rounded-lg border">
              {projects.length === 0 ? (
                <p className="px-3 py-4 text-center text-sm text-muted-foreground">No projects yet. Create one first.</p>
              ) : (
                projects.map((p) => {
                  const checked = projectIds.includes(p.id);
                  return (
                    <label key={p.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent/50">
                      <Checkbox checked={checked} onCheckedChange={(v) => setProjectIds((ids) => (v ? [...ids, p.id] : ids.filter((x) => x !== p.id)))} />
                      <ProjectIcon project={p} className="size-5" />
                      <span className="min-w-0 flex-1 truncate">{p.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{p.key}</span>
                    </label>
                  );
                })
              )}
            </div>
            {!guestOk ? <p className="text-xs text-muted-foreground">Pick at least one project.</p> : null}
          </div>
        ) : null}
      </div>
      <DialogFooter className="border-t px-5 py-3">
        <Button type="button" variant="ghost" onClick={onDone}>Cancel</Button>
        <Button type="submit" disabled={create.isPending || !emailOk || !guestOk}>
          {create.isPending ? <ButtonSpinner /> : <Link2 />} Create invite link
        </Button>
      </DialogFooter>
    </form>
  );
}
