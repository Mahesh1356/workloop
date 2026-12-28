"use client";

import { useState } from "react";
import { BASE_HINT } from "@/lib/shared/permissions";
import { rolesOf, useRoles } from "./roles-hooks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { Check, Copy, Link2, Mail, ShieldCheck, User, UserRound } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChoiceCards } from "@/components/projects/form-bits";
import { ProjectIcon } from "@/components/common/item-meta";
import { post } from "@/lib/client/api";
import { useProjects } from "@/lib/client/hooks";
import { MAX_INVITE_EMAILS, parseInviteEmails, type InviteEmailResult } from "@/lib/shared/invite-email";
import { sk, type Invite } from "./hooks";
import { ProjectAccessFields, type ProjectAccess } from "./project-access";

type Role = "member" | "admin" | "guest";
type InviteAccess = { role: Role; role_id?: string; project_ids?: string[]; project_role?: "viewer" | "member"; project_role_id?: string; project_access?: ProjectAccess };

const ROLE_ICON: Record<string, React.ReactNode> = { member: <User />, admin: <ShieldCheck />, guest: <UserRound /> };

export const INVITE_ROLE_OPTIONS = [
  { value: "member" as const, title: "Member", description: "Creates projects and works in all workspace projects, or only the ones you pick.", icon: <User /> },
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
    mutationFn: (body: InviteAccess & { email?: string | null }) =>
      post<{ invite: Invite; link: string }>("/invites", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: sk.invites }),
    onError: (e) => toast.error(errorText(e, "Couldn't create the invite")),
  });
}

export function useEmailInvites() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: InviteAccess & { emails: string[] }) => post<{ results: InviteEmailResult[] }>("/invites/email", body),
    onSuccess: () => qc.invalidateQueries({ queryKey: sk.invites }),
  });
}

export function InviteEmailAddresses({ id, value, onChange, disabled, error }: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error: string | null;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Email addresses</Label>
      <Textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} disabled={disabled} autoComplete="off" spellCheck={false}
        placeholder="alex@example.com, sam@example.com" aria-invalid={!!error} aria-describedby={`${id}-help${error ? ` ${id}-error` : ""}`} />
      <p id={`${id}-help`} className="text-xs text-muted-foreground">
        Paste up to {MAX_INVITE_EMAILS} addresses, separated by commas or new lines. Invitations use the workspace email connection.
      </p>
      {error ? <p id={`${id}-error`} className="break-words text-sm text-destructive">{error}</p> : null}
    </div>
  );
}

export function inviteEmailError({ addresses, invalid }: ReturnType<typeof parseInviteEmails>): string | null {
  if (addresses.length > MAX_INVITE_EMAILS) return `Enter up to ${MAX_INVITE_EMAILS} email addresses at a time.`;
  if (invalid.length) return `Check these email addresses: ${invalid.join(", ")}`;
  return null;
}

export function InviteEmailResults({ results }: { results: InviteEmailResult[] }) {
  return (
    <ul aria-label="Invitation results" className="divide-y rounded-md border">
      {results.map((result) => (
        <li key={result.email} className="space-y-2 p-3">
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-sm">
            <span className="min-w-0 break-all">{result.email}</span>
            <span className={result.sent ? "text-success" : "text-destructive"}>
              {result.sent ? "Sent" : "Email could not be sent"}
            </span>
          </div>
          {!result.sent ? <CopyLink link={result.link} /> : null}
        </li>
      ))}
    </ul>
  );
}

export function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const send = useEmailInvites();
  const changeOpen = (next: boolean) => {
    if (!next && send.isPending) return;
    if (!next) send.reset();
    onOpenChange(next);
  };
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="max-h-[92svh] gap-0 overflow-y-auto p-0 sm:max-w-lg">
        {open ? <InviteForm send={send} onDone={() => changeOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

function InviteForm({ send, onDone }: { send: ReturnType<typeof useEmailInvites>; onDone: () => void }) {
  const create = useCreateInvite();
  const { data: projects = [] } = useProjects();
  const { data: roleData } = useRoles();
  const wsRoles = rolesOf(roleData, "workspace").filter((r) => r.base !== "owner");
  const guestProjectRoles = rolesOf(roleData, "project").filter((r) => r.base !== "admin");
  const [roleId, setRoleId] = useState<string>("");
  const picked = wsRoles.find((r) => r.id === roleId) ?? wsRoles.find((r) => r.key === "member");
  const role: Role = (picked?.base as Role) ?? "member";
  const [projectRoleId, setProjectRoleId] = useState<string>("");
  const pickedProjectRole = guestProjectRoles.find((r) => r.id === projectRoleId) ?? guestProjectRoles.find((r) => r.key === "viewer");
  const [email, setEmail] = useState("");
  const [byEmail, setByEmail] = useState(false);
  const [addresses, setAddresses] = useState("");
  const [projectIds, setProjectIds] = useState<string[]>([]);
  const [link, setLink] = useState<string | null>(null);
  const [access, setAccess] = useState<ProjectAccess>("all");
  const [memberProjectIds, setMemberProjectIds] = useState<string[]>([]);
  const [memberRoleId, setMemberRoleId] = useState("");
  const memberRole = guestProjectRoles.find((r) => r.id === memberRoleId) ?? guestProjectRoles.find((r) => r.key === "developer");
  const selected = role === "member" && access === "selected";

  const emailOk = !email.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const guestOk = (role !== "guest" || projectIds.length > 0) && (!selected || memberProjectIds.length > 0);
  const parsed = parseInviteEmails(addresses);
  const addressError = inviteEmailError(parsed);
  const pending = create.isPending || send.isPending;
  const canSubmit = guestOk && (byEmail ? parsed.addresses.length > 0 && !addressError : emailOk);

  if (send.data) {
    return (
      <>
        <DialogHeader className="border-b px-5 py-4">
          <DialogTitle>Invitation results</DialogTitle>
          <DialogDescription>{send.data.results.every((result) => result.sent)
            ? "All invitations were sent."
            : "Copy an invite link for anyone whose email could not be sent."}</DialogDescription>
        </DialogHeader>
        <div className="px-5 py-5"><InviteEmailResults results={send.data.results} /></div>
        <DialogFooter className="border-t px-5 py-3">
          <Button variant="ghost" onClick={() => { send.reset(); setAddresses(""); }}>Invite more people</Button>
          <Button onClick={onDone}>Done</Button>
        </DialogFooter>
      </>
    );
  }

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
        if (pending || !canSubmit) return;
        const invite: InviteAccess = {
          role,
          role_id: picked?.id,
          project_ids: role === "guest" ? projectIds : selected ? memberProjectIds : [],
          project_role: (selected ? memberRole?.base : pickedProjectRole?.base) === "member" ? "member" : "viewer",
          project_role_id: role === "guest" ? pickedProjectRole?.id : selected ? memberRole?.id : undefined,
          project_access: role === "member" ? access : "all",
        };
        if (byEmail) send.mutate({ ...invite, emails: parsed.addresses });
        else create.mutate({ ...invite, email: email.trim() || null }, { onSuccess: (r) => setLink(r.link) });
      }}
    >
      <DialogHeader className="border-b px-5 py-4">
        <DialogTitle>Invite people</DialogTitle>
        <DialogDescription>Create a one-time invite link to share privately, or send invitations by email.</DialogDescription>
      </DialogHeader>
      <div className="space-y-5 px-5 py-5">
        <div className="space-y-2">
          <Label>Role</Label>
          {wsRoles.length ? (
            <ChoiceCards
              name="Role"
              value={picked?.id ?? ""}
              onChange={setRoleId}
              options={wsRoles.map((r) => ({ value: r.id, title: r.name, description: r.description || BASE_HINT.workspace[r.base] || "", icon: ROLE_ICON[r.base] ?? <User /> }))}
              className="sm:grid-cols-1"
            />
          ) : (
            <ChoiceCards name="Role" value={role} onChange={() => {}} options={INVITE_ROLE_OPTIONS} className="sm:grid-cols-1" disabled />
          )}
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox checked={byEmail} disabled={pending} onCheckedChange={(checked) => { setByEmail(checked === true); send.reset(); }} />
          Send by email
        </label>
        {byEmail ? (
          <InviteEmailAddresses id="inv-addresses" value={addresses} onChange={setAddresses} disabled={pending} error={addressError} />
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="inv-email">Email <span className="font-normal text-muted-foreground">(optional)</span></Label>
            <Input id="inv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@company.com" aria-invalid={!emailOk} />
            <p className="text-xs text-muted-foreground">If you add one, only that email can use the link.</p>
          </div>
        )}
        {byEmail && send.isError ? <p role="alert" className="text-sm text-destructive">{errorText(send.error, "Couldn't send invitations")}</p> : null}
        {role === "member" ? (
          <ProjectAccessFields
            access={access}
            onAccess={setAccess}
            projectIds={memberProjectIds}
            onProjectIds={setMemberProjectIds}
            projectRoleId={memberRole?.id ?? ""}
            onProjectRoleId={setMemberRoleId}
            projects={projects}
          />
        ) : null}
        {selected && !memberProjectIds.length ? <p className="-mt-3 text-xs text-muted-foreground">Pick at least one project.</p> : null}
        {role === "guest" ? (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <Label>Projects they can open</Label>
              <Select value={pickedProjectRole?.id ?? ""} onValueChange={setProjectRoleId}>
                <SelectTrigger size="sm" className="h-8 w-40"><SelectValue placeholder="Project role" /></SelectTrigger>
                <SelectContent>
                  {guestProjectRoles.map((r) => <SelectItem key={r.id} value={r.id}>As {r.name.toLowerCase()}</SelectItem>)}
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
        <Button type="button" variant="ghost" onClick={onDone} disabled={pending}>Cancel</Button>
        <Button type="submit" disabled={pending || !canSubmit}>
          {pending ? <ButtonSpinner /> : byEmail ? <Mail /> : <Link2 />} {byEmail ? "Send invitations" : "Create invite link"}
        </Button>
      </DialogFooter>
    </form>
  );
}
