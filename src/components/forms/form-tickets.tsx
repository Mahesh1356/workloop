"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ArrowRight, CircleDot, FolderKanban, ListChecks, Plus, Ticket, UserCheck } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PendingButton } from "@/components/common/pending-button";
import { PRIORITY_META, PriorityIcon, ProjectIcon, StatusIcon, TypeIcon } from "@/components/common/item-meta";
import { FieldRow, PersonPicker } from "@/components/projects/form-bits";
import { useCreateDialogs } from "@/components/app/shell/create-dialogs";
import { useProjectMeta } from "@/components/items/hooks";
import { errorText } from "@/lib/client/action-toast";
import { usePeople, useProjects } from "@/lib/client/hooks";
import { priorities } from "@/lib/shared/schemas";
import { ticketMap, ticketFromResponse, type FormField, type TicketMap } from "@/lib/shared/forms";
import { FieldTypeGlyph } from "./field-type-icon";
import { FormBadge } from "./fill-fields";
import { useSaveForm } from "./hooks";
import type { Form } from "./types";

const NONE = "__none";
const NEW_PROJECT = "__new";

/** Tickets tab: the "Create a ticket for every response" checkbox, where tickets go, and which answer fills which ticket field. */
export function FormTickets({ form }: { form: Form }) {
  const save = useSaveForm(form.id);
  const create = useCreateDialogs();
  const { data: projects = [] } = useProjects();
  const { data: people = [] } = usePeople();
  // Projects where the person can add tickets (the server checks the exact permission).
  const usable = projects.filter((p) => !p.archived_at && (p.my_role === "admin" || p.my_role === "member"));

  const [enabled, setEnabled] = useState(form.ticket_enabled);
  const [projectId, setProjectId] = useState<string | null>(form.ticket_project_id);
  const [statusId, setStatusId] = useState<string | null>(form.ticket_status_id);
  const [typeId, setTypeId] = useState<string | null>(form.ticket_type_id);
  const [map, setMap] = useState<TicketMap>(ticketMap.parse(form.ticket_map ?? {}));
  const project = projects.find((p) => p.id === projectId);
  const { data: meta } = useProjectMeta(project?.key);
  const statuses = meta?.statuses ?? [];
  const types = (meta?.types ?? []).filter((t) => !t.hidden && t.level !== "subtask");

  const pick = (types: FormField["type"][]) => form.fields.filter((f) => types.includes(f.type));
  const dirty =
    enabled !== form.ticket_enabled ||
    projectId !== form.ticket_project_id ||
    statusId !== form.ticket_status_id ||
    typeId !== form.ticket_type_id ||
    JSON.stringify(map) !== JSON.stringify(ticketMap.parse(form.ticket_map ?? {}));
  const valid = !enabled || !!projectId;

  const preview = useMemo(() => {
    const answers: Record<string, string | number | string[]> = {};
    for (const f of form.fields) {
      if (f.type === "dropdown" || f.type === "checkbox") answers[f.id] = f.type === "dropdown" ? (f.options[0] ?? "") : f.options.slice(0, 1);
      else if (f.type === "rating") answers[f.id] = f.max;
      else if (f.type === "date") answers[f.id] = "2027-01-31";
      else if (f.type !== "file") answers[f.id] = `Answer to “${f.label || "question"}”`;
    }
    return ticketFromResponse({ title: form.title, fields: form.fields, ticket_map: map }, { number: form.response_count + 1, answers });
  }, [form, map]);

  const onSave = () =>
    save.mutate(
      { version: form.version, ticket_enabled: enabled, ticket_project_id: projectId, ticket_status_id: statusId, ticket_type_id: typeId, ticket_map: map },
      {
        onSuccess: () => toast.success(enabled ? `Every new response becomes a ticket in ${project?.name ?? "the project"}` : "Ticket settings saved"),
        onError: (e) => toast.error(errorText(e, "Couldn't save ticket settings")),
      },
    );

  const chooseProject = (v: string) => {
    if (v === NEW_PROJECT) {
      create.open("project", {
        name: form.title,
        method: "kanban",
        onCreated: (p: { id: string }) => {
          setProjectId(p.id);
          setStatusId(null);
          setTypeId(null);
        },
      });
      return;
    }
    setProjectId(v);
    setStatusId(null);
    setTypeId(null);
  };

  return (
    <div className="space-y-6" data-testid="form-tickets">
      <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-4 md:p-5">
        <Checkbox checked={enabled} onCheckedChange={(c) => setEnabled(c === true)} className="mt-0.5" aria-label="Create a ticket for every response" />
        <span>
          <span className="block text-sm font-medium">Create a ticket for every response</span>
          <span className="mt-0.5 block text-ui text-muted-foreground">
            Each new response becomes a ticket right away, with a Form badge and a link back to the response. Leave it off to use this as a normal form;
            you can still turn one response into a ticket from the Responses tab.
          </span>
        </span>
      </label>

      <div className={enabled ? "" : "pointer-events-none opacity-50"} aria-disabled={!enabled}>
        <div className="rounded-xl border bg-card">
          <div className="divide-y px-4 md:px-6">
            <FieldRow icon={<FolderKanban />} tone="blue" label="Project" hint="Where the tickets go. You need permission to create tickets there.">
              <Select value={projectId ?? undefined} onValueChange={chooseProject} disabled={!enabled}>
                <SelectTrigger className="w-full sm:w-80" aria-label="Ticket project"><SelectValue placeholder="Pick a project" /></SelectTrigger>
                <SelectContent>
                  {usable.map((p) => (
                    <SelectItem key={p.id} value={p.id}><ProjectIcon project={p} className="size-4 text-[8px]" /> {p.name}</SelectItem>
                  ))}
                  <SelectSeparator />
                  <SelectItem value={NEW_PROJECT}><Plus /> New project…</SelectItem>
                </SelectContent>
              </Select>
            </FieldRow>
            <FieldRow icon={<CircleDot />} tone="violet" label="Status and type" hint="New tickets start here. Empty means the project's first To do status and its usual type.">
              <div className="flex flex-col gap-2 sm:flex-row">
                <Select value={statusId ?? NONE} onValueChange={(v) => setStatusId(v === NONE ? null : v)} disabled={!enabled || !project}>
                  <SelectTrigger className="w-full sm:w-48" aria-label="Ticket status"><SelectValue placeholder="Status" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>First To do status</SelectItem>
                    {statuses.map((s) => <SelectItem key={s.id} value={s.id}><StatusIcon category={s.category} color={s.color} /> {s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={typeId ?? NONE} onValueChange={(v) => setTypeId(v === NONE ? null : v)} disabled={!enabled || !project}>
                  <SelectTrigger className="w-full sm:w-44" aria-label="Ticket type"><SelectValue placeholder="Type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Usual type</SelectItem>
                    {types.map((t) => <SelectItem key={t.id} value={t.id}><TypeIcon icon={t.icon} color={t.color} /> {t.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </FieldRow>
            <FieldRow icon={<ListChecks />} tone="orange" label="Answers to ticket fields" hint="Pick which question fills each ticket field.">
              <div className="space-y-2">
                <MapRow label="Title" value={map.title_field} onChange={(v) => setMap({ ...map, title_field: v })} fields={pick(["short_text", "long_text", "dropdown", "date"])} empty="Form title and number" disabled={!enabled} />
                <MapRow label="Description" value={map.description_field} onChange={(v) => setMap({ ...map, description_field: v })} fields={pick(["short_text", "long_text"])} empty="Nothing extra" disabled={!enabled} />
                <MapRow label="Priority" value={map.priority_field} onChange={(v) => setMap({ ...map, priority_field: v })} fields={pick(["dropdown"])} empty="Fixed priority" disabled={!enabled} />
                {!map.priority_field ? (
                  <div className="grid grid-cols-[6.5rem_auto_minmax(0,1fr)] items-center gap-2 text-sm">
                    <span />
                    <span />
                    <Select value={map.priority} onValueChange={(v) => setMap({ ...map, priority: v as TicketMap["priority"] })} disabled={!enabled}>
                      <SelectTrigger size="sm" className="w-full sm:w-52" aria-label="Fixed priority"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {[...priorities].reverse().map((p) => <SelectItem key={p} value={p}><PriorityIcon priority={p} /> {PRIORITY_META[p].label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                ) : null}
                <MapRow label="Due date" value={map.due_field} onChange={(v) => setMap({ ...map, due_field: v })} fields={pick(["date"])} empty="No due date" disabled={!enabled} />
                <label className="flex cursor-pointer items-center justify-between gap-3 pt-2 text-sm">
                  <span>Add every answer to the description</span>
                  <Switch checked={map.include_all} onCheckedChange={(include_all) => setMap({ ...map, include_all })} disabled={!enabled} aria-label="Add every answer to the description" />
                </label>
              </div>
            </FieldRow>
            <FieldRow icon={<UserCheck />} tone="green" label="Assignee" hint="Optional. Who picks up new tickets.">
              <PersonPicker people={people} value={map.assignee_id} onChange={(assignee_id) => setMap({ ...map, assignee_id })} allowNone placeholder="No assignee" disabled={!enabled} className="w-full sm:w-80" />
            </FieldRow>
          </div>
        </div>
      </div>

      {enabled ? (
        <div className="rounded-xl border bg-card p-4 md:p-5">
          <div className="mb-3 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">What a new ticket looks like</div>
          <div className="rounded-xl border bg-background p-3 shadow-(--card-shadow)">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="font-mono">{project?.key ?? "KEY"}-?</span>
              <FormBadge />
              <span className="ml-auto inline-flex items-center gap-1"><PriorityIcon priority={preview.priority} /> {PRIORITY_META[preview.priority].label}</span>
            </div>
            <p className="mt-2 text-ui font-medium">{preview.title}</p>
            {preview.due_date ? <p className="mt-1 text-xs text-muted-foreground">Due {preview.due_date}</p> : null}
          </div>
        </div>
      ) : null}

      <div className="flex items-center justify-end gap-2">
        {!valid ? <span className="text-xs text-warning">Pick a project first</span> : null}
        <PendingButton disabled={!dirty || !valid} pending={save.isPending} onClick={onSave}>
          <Ticket /> Save ticket settings
        </PendingButton>
      </div>
    </div>
  );
}

function MapRow({ label, value, onChange, fields, empty, disabled }: { label: string; value: string | null; onChange: (v: string | null) => void; fields: FormField[]; empty: string; disabled?: boolean }) {
  return (
    <div className="grid grid-cols-[6.5rem_auto_minmax(0,1fr)] items-center gap-2 text-sm">
      <span className="font-medium">{label}</span>
      <ArrowRight className="size-3.5 text-muted-foreground" />
      <Select value={value ?? NONE} onValueChange={(v) => onChange(v === NONE ? null : v)} disabled={disabled}>
        <SelectTrigger size="sm" className="w-full sm:w-52" aria-label={`${label} comes from`}><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{empty}</SelectItem>
          {fields.map((f) => {
            return <SelectItem key={f.id} value={f.id}><FieldTypeGlyph type={f.type} /> <span className="truncate">{f.label || "Untitled question"}</span></SelectItem>;
          })}
        </SelectContent>
      </Select>
    </div>
  );
}
