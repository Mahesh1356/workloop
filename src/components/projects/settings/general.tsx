"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText, startActionToast } from "@/lib/client/action-toast";
import { ApiClientError } from "@/lib/client/api";
import { AlignLeft, Archive, CopyPlus, Crown, Eye, Hash, KeyRound, Palette, RotateCcw, Timer, Trash2, Workflow } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { patch, post, del } from "@/lib/client/api";
import { usePeople } from "@/lib/client/hooks";
import { projectKey as keySchema, suggestKey } from "@/lib/shared/schemas";
import { Checkbox } from "@/components/ui/checkbox";
import { DEFAULT_POINT_SCALE, parsePointScale } from "../constants";
import { ChoiceCards, FieldRow, PersonPicker } from "../form-bits";
import { IconColorPicker } from "../pickers";
import { METHOD_OPTIONS, VISIBILITY_OPTIONS } from "../create-project-dialog";
import { errorMessage, useInvalidateProject, type ProjectDetail } from "../hooks";
import { ReadOnlyNote } from "./bits";

export function GeneralTab({ detail }: { detail: ProjectDetail }) {
  // Remount the form when a newer version arrives so it shows saved values.
  return <GeneralForm key={detail.project.version} detail={detail} />;
}

function GeneralForm({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const admin = detail.my_role === "admin";
  const invalidate = useInvalidateProject();
  const { data: people = [] } = usePeople();

  const [name, setName] = useState(p.name);
  const [description, setDescription] = useState(p.description ?? "");
  const [look, setLook] = useState({ icon: p.icon, color: p.color });
  const [leadId, setLeadId] = useState<string | null>(p.lead_id);
  const [visibility, setVisibility] = useState(p.visibility);
  const [method, setMethod] = useState(p.method);
  const [estimate, setEstimate] = useState(p.estimate_type);
  const [scaleText, setScaleText] = useState((p.point_scale?.length ? p.point_scale : DEFAULT_POINT_SCALE).join(", "));
  const [days, setDays] = useState(String(p.sprint_days));

  const scale = parsePointScale(scaleText);
  const daysNum = Number(days);
  const daysOk = Number.isInteger(daysNum) && daysNum >= 1 && daysNum <= 60;
  const changes: Record<string, unknown> = {};
  if (name.trim() !== p.name) changes.name = name.trim();
  if ((description.trim() || null) !== (p.description || null)) changes.description = description.trim() || null;
  if (look.icon !== p.icon) changes.icon = look.icon;
  if (look.color !== p.color) changes.color = look.color;
  if (leadId !== p.lead_id) changes.lead_id = leadId;
  if (visibility !== p.visibility) changes.visibility = visibility;
  if (method !== p.method) changes.method = method;
  if (estimate !== p.estimate_type) changes.estimate_type = estimate;
  if (scale && scale.join(",") !== (p.point_scale ?? []).join(",")) changes.point_scale = scale;
  if (daysOk && daysNum !== p.sprint_days) changes.sprint_days = daysNum;
  const dirty = Object.keys(changes).length > 0;
  const valid = name.trim().length > 0 && !!scale && daysOk;

  const save = useMutation({
    mutationFn: () => patch(`/projects/${p.key}`, { version: p.version, ...changes }),
    onSuccess: () => toast.success("Project settings saved"),
    onError: (e) => toast.error(conflictOr(e, "Couldn't save project settings")),
    onSettled: () => invalidate(p.key),
  });

  const reset = () => {
    setName(p.name); setDescription(p.description ?? ""); setLook({ icon: p.icon, color: p.color }); setLeadId(p.lead_id);
    setVisibility(p.visibility); setMethod(p.method); setEstimate(p.estimate_type);
    setScaleText((p.point_scale?.length ? p.point_scale : DEFAULT_POINT_SCALE).join(", ")); setDays(String(p.sprint_days));
  };

  return (
    <div className="space-y-8">
      {!admin ? <ReadOnlyNote /> : null}
      <form
        onSubmit={(e) => { e.preventDefault(); if (dirty && valid) save.mutate(); }}
        className="rounded-xl border bg-card"
      >
        <div className="divide-y px-4 md:px-6">
          <FieldRow icon={<Palette />} tone="pink" label="Name and look" hint="Shown in the sidebar, breadcrumbs and project lists." htmlFor="ps-name">
            <div className="flex items-center gap-3">
              <IconColorPicker icon={look.icon} color={look.color} label={p.key} onChange={setLook} disabled={!admin} />
              <Input id="ps-name" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} disabled={!admin} aria-invalid={!name.trim()} />
            </div>
          </FieldRow>
          <FieldRow icon={<AlignLeft />} tone="blue" label="Description" htmlFor="ps-desc">
            <Textarea id="ps-desc" rows={3} value={description} maxLength={5000} onChange={(e) => setDescription(e.target.value)} disabled={!admin} placeholder="What is this project about?" />
          </FieldRow>
          <FieldRow icon={<Crown />} tone="yellow" label="Project lead" hint="The go-to person for this project.">
            <PersonPicker people={people.filter((x) => x.workspace_role !== "guest")} value={leadId} onChange={setLeadId} disabled={!admin} allowNone placeholder="No lead" className="sm:max-w-sm" />
          </FieldRow>
          <FieldRow icon={<Eye />} tone="violet" label="Visibility">
            <ChoiceCards value={visibility} onChange={setVisibility} options={VISIBILITY_OPTIONS} disabled={!admin} name="Visibility" />
          </FieldRow>
          <FieldRow icon={<Workflow />} tone="green" label="Method" hint="Switching to Kanban hides sprints; existing sprints are kept.">
            <ChoiceCards value={method} onChange={setMethod} options={METHOD_OPTIONS} disabled={!admin} name="Method" />
          </FieldRow>
          <FieldRow icon={<Hash />} tone="cyan" label="Estimates" hint="Story points power velocity, burndown and capacity.">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Estimate with</Label>
                <Select value={estimate} onValueChange={(v) => setEstimate(v as typeof estimate)} disabled={!admin}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="points">Story points</SelectItem>
                    <SelectItem value="none">No estimates</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {estimate === "points" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="ps-scale" className="text-xs text-muted-foreground">Point scale</Label>
                  <Input id="ps-scale" value={scaleText} onChange={(e) => setScaleText(e.target.value)} disabled={!admin} aria-invalid={!scale} />
                  {!scale ? <p className="text-xs text-destructive">Whole numbers separated by commas, no repeats</p> : null}
                </div>
              ) : null}
            </div>
          </FieldRow>
          {method === "scrum" ? (
            <FieldRow icon={<Timer />} tone="orange" label="Sprint length" hint="Default length for new sprints." htmlFor="ps-days">
              <div className="flex items-center gap-2">
                <Input id="ps-days" inputMode="numeric" className="w-24" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} disabled={!admin} aria-invalid={!daysOk} />
                <span className="text-sm text-muted-foreground">days</span>
              </div>
            </FieldRow>
          ) : null}
        </div>
        {admin ? (
          <div className="flex items-center justify-end gap-2 rounded-b-xl border-t bg-muted/30 px-4 py-3 md:px-6">
            {dirty ? <span className="mr-auto text-xs text-muted-foreground">You have unsaved changes</span> : null}
            <Button type="button" variant="ghost" size="sm" disabled={!dirty || save.isPending} onClick={reset}>Discard</Button>
            <Button type="submit" size="sm" disabled={!dirty || !valid || save.isPending}>
              {save.isPending ? <ButtonSpinner /> : null} Save changes
            </Button>
          </div>
        ) : null}
      </form>

      <DuplicateSection detail={detail} />
      {admin ? <DangerZone detail={detail} /> : null}
    </div>
  );
}

function DangerZone({ detail }: { detail: ProjectDetail }) {
  const p = detail.project;
  const router = useRouter();
  const invalidate = useInvalidateProject();
  const [keyOpen, setKeyOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);

  const archive = useMutation({
    mutationFn: () => post(`/projects/${p.key}/${p.archived_at ? "restore" : "archive"}`),
    // Archiving hides the project for everyone, so the message offers Undo (WL-49).
    onSuccess: () =>
      p.archived_at
        ? toast.success("Project unarchived")
        : toast.success("Project archived", {
            description: "It's hidden from the sidebar and project lists for everyone.",
            action: {
              label: "Undo",
              onClick: () =>
                post(`/projects/${p.key}/restore`)
                  .then(() => toast.success("Project unarchived"))
                  .catch((e) => toast.error(conflictOr(e, "Couldn't unarchive the project")))
                  .finally(() => invalidate(p.key)),
            },
            duration: 10_000,
          }),
    onError: (e) => toast.error(conflictOr(e, p.archived_at ? "Couldn't unarchive the project" : "Couldn't archive the project")),
    onSettled: () => invalidate(p.key),
  });
  const trash = useMutation({
    mutationFn: () => del(`/projects/${p.key}`),
    onMutate: () => ({ t: startActionToast(`Moving ${p.name} to trash…`) }),
    onSuccess: async (_r, _v, ctx) => {
      (ctx?.t ?? startActionToast()).success(`${p.name} moved to trash`, { description: "Admins can restore it from Projects › Trash for 30 days." });
      await invalidate(p.key);
      router.push("/projects");
    },
    onError: (e, _v, ctx) => (ctx?.t ?? startActionToast()).fail(conflictOr(e, "Couldn't move the project to trash")),
  });

  const rows = [
    {
      icon: KeyRound,
      title: "Change ticket key",
      text: <>Currently <span className="font-mono font-medium text-foreground">{p.key}</span>. Old links and IDs like {p.key}-12 keep working.</>,
      action: <Button variant="outline" size="sm" onClick={() => setKeyOpen(true)}>Change key</Button>,
    },
    {
      icon: p.archived_at ? RotateCcw : Archive,
      title: p.archived_at ? "Unarchive project" : "Archive project",
      text: p.archived_at ? "Bring it back to the sidebar and project lists." : "Hide it from the sidebar and lists. Everything stays readable.",
      action: (
        <Button variant="outline" size="sm" disabled={archive.isPending} onClick={() => archive.mutate()}>
          {archive.isPending ? <ButtonSpinner /> : null} {p.archived_at ? "Unarchive" : "Archive"}
        </Button>
      ),
    },
    {
      icon: Trash2,
      title: "Move to trash",
      text: "The project and its tickets disappear for everyone. Admins can restore it within 30 days.",
      action: <Button variant="destructive" size="sm" disabled={!!p.deleted_at} onClick={() => setTrashOpen(true)}>Move to trash</Button>,
    },
  ];

  return (
    <section>
      <h2 className="mb-3 text-sm font-semibold text-destructive">Danger zone</h2>
      <div className="divide-y rounded-xl border border-destructive/30 bg-card">
        {rows.map((r) => (
          <div key={r.title} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center md:px-6">
            <r.icon className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium">{r.title}</div>
              <div className="text-xs text-muted-foreground">{r.text}</div>
            </div>
            <div className="shrink-0">{r.action}</div>
          </div>
        ))}
      </div>
      <ChangeKeyDialog open={keyOpen} onOpenChange={setKeyOpen} detail={detail} />
      <AlertDialog open={trashOpen} onOpenChange={setTrashOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move {p.name} to trash?</AlertDialogTitle>
            <AlertDialogDescription>
              Nobody will see this project or its tickets until it&apos;s restored. It will be deleted for good after 30 days.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-white hover:bg-destructive/90" onClick={() => trash.mutate()}>
              Move to trash
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function DuplicateSection({ detail }: { detail: ProjectDetail }) {
  const [open, setOpen] = useState(false);
  return (
    <section>
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row sm:items-center md:px-6">
        <CopyPlus className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-medium">Duplicate project</div>
          <div className="text-xs text-muted-foreground">
            A new project with the same settings, workflow, ticket types, priorities, labels and custom fields. Tickets, sprints and milestones are not copied.
          </div>
        </div>
        <div className="shrink-0"><Button variant="outline" size="sm" onClick={() => setOpen(true)}>Duplicate</Button></div>
      </div>
      {open ? <DuplicateDialog detail={detail} onClose={() => setOpen(false)} /> : null}
    </section>
  );
}

function DuplicateDialog({ detail, onClose }: { detail: ProjectDetail; onClose: () => void }) {
  const p = detail.project;
  const router = useRouter();
  const invalidate = useInvalidateProject();
  const [name, setName] = useState(`${p.name} (copy)`);
  const [keyInput, setKeyInput] = useState<string | null>(null);
  const [members, setMembers] = useState(false);
  const key = keyInput ?? (name.trim() ? suggestKey(name) : "");
  const check = keySchema.safeParse(key);
  const keyErr = key && !check.success ? check.error.issues[0]?.message : null;
  const valid = !!name.trim() && check.success;
  const m = useMutation({
    mutationFn: () => post<{ project: { key: string; name: string } }>(`/projects/${p.key}/duplicate`, { name: name.trim(), key, members }),
    onMutate: () => ({ t: startActionToast(`Duplicating ${p.name}…`) }),
    onSuccess: async ({ project }, _v, ctx) => {
      (ctx?.t ?? startActionToast()).success(`${project.name} is ready`, { description: "Same settings, no tickets." });
      onClose();
      await invalidate(project.key);
      router.push(`/p/${project.key}`);
    },
    onError: (e, _v, ctx) => (ctx?.t ?? startActionToast()).fail(conflictOr(e, "Couldn't duplicate the project")),
  });
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => { e.preventDefault(); if (valid) m.mutate(); }}>
          <DialogHeader>
            <DialogTitle>Duplicate {p.name}</DialogTitle>
            <DialogDescription>
              Copies settings, workflow, ticket types, priorities, labels and custom fields. Tickets, sprints, milestones, docs and integrations stay in {p.name}. You become the new project&apos;s admin.
            </DialogDescription>
          </DialogHeader>
          <div className="my-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="dup-name">Name</Label>
              <Input id="dup-name" autoFocus value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dup-key">Ticket key</Label>
              <Input id="dup-key" value={key} maxLength={6} className="font-mono tracking-wider uppercase" onChange={(e) => setKeyInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} aria-invalid={!!keyErr} />
              <p className={keyErr ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{keyErr ?? "2–6 letters or digits, starting with a letter"}</p>
            </div>
            <label className="flex items-start gap-2.5 text-sm">
              <Checkbox checked={members} onCheckedChange={(v) => setMembers(v === true)} className="mt-0.5" />
              <span>
                Add the same members
                <span className="block text-xs text-muted-foreground">People and teams join with the roles they have here.</span>
              </span>
            </label>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={!valid || m.isPending}>{m.isPending ? <ButtonSpinner /> : null} Duplicate</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ChangeKeyDialog({ open, onOpenChange, detail }: { open: boolean; onOpenChange: (v: boolean) => void; detail: ProjectDetail }) {
  const p = detail.project;
  const router = useRouter();
  const invalidate = useInvalidateProject();
  const [value, setValue] = useState("");
  const check = keySchema.safeParse(value);
  const err = value && !check.success ? check.error.issues[0]?.message : value === p.key ? "That's the current key" : null;
  const m = useMutation({
    mutationFn: () => post<{ project: { key: string } }>(`/projects/${p.key}/key`, { key: value }),
    onSuccess: async ({ project }) => {
      toast.success(`Key changed to ${project.key}`, { description: `${p.key}-… links still work.` });
      onOpenChange(false);
      await invalidate(p.key);
      await invalidate(project.key);
      router.replace(`/p/${project.key}/settings`);
    },
    onError: (e) => toast.error(conflictOr(e, "Couldn't change the key")),
  });
  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) setValue(""); }}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={(e) => { e.preventDefault(); if (check.success && !err) m.mutate(); }}>
          <DialogHeader>
            <DialogTitle>Change ticket key</DialogTitle>
            <DialogDescription>
              Every ticket gets the new prefix ({p.key}-12 becomes {value || "NEW"}-12). The old key stays reserved for this project, so existing links and mentions keep working.
            </DialogDescription>
          </DialogHeader>
          <div className="my-5 space-y-1.5">
            <Label htmlFor="ck-key">New key</Label>
            <Input id="ck-key" autoFocus value={value} maxLength={6} placeholder={p.key} className="font-mono tracking-wider uppercase" onChange={(e) => setValue(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} aria-invalid={!!err} />
            <p className={err ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>{err ?? "2–6 letters or digits, starting with a letter"}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!check.success || !!err || m.isPending}>{m.isPending ? <ButtonSpinner /> : null} Change key</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The friendly conflict message, or "<prefix>: <reason>". */
function conflictOr(e: unknown, prefix: string) {
  return e instanceof ApiClientError && e.code === "version_conflict" ? errorMessage(e) : errorText(e, prefix);
}
