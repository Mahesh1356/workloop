"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Editor, JSONContent } from "@tiptap/react";
import { ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import type { CreateDialogProps } from "@/components/app/shell/create-dialogs";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Kbd } from "@/components/ui/kbd";
import { ProjectIcon } from "@/components/common/item-meta";
import { RichTextEditor, isEmptyDoc } from "@/components/editor/rich-text-editor";
import { useProjects } from "@/lib/client/hooks";
import { withoutLocalImages } from "@/lib/shared/tiptap";
import { cn } from "@/lib/utils";
import { useCreateItem, useProjectMeta, useUpdateItem } from "./hooks";
import { useItemSheet } from "./item-sheet";
import { useStagedImages } from "./staged-images";
import { AssigneePicker, ComponentsPicker, DatePicker, LabelsPicker, MilestonePicker, Picker, PointsPicker, PriorityPicker, PropButton, SprintPicker, StatusPicker, TypePicker } from "./pickers";
import type { ItemRow, Priority } from "./types";

type Fields = {
  type_id: string | null;
  status_id: string | null;
  priority: Priority;
  /** The chosen project priority; cleared when the project changes. */
  priority_id?: string;
  assignee_id: string | null;
  label_ids: string[];
  component_ids: string[];
  story_points: number | null;
  due_date: string | null;
  sprint_id: string | null;
  milestone_id: string | null;
  parent_id: string | null;
};

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/**
 * Quick create (Plane-style). Opened with useCreateDialogs().open("item", defaults);
 * defaults may carry projectKey, title, status_id, type_id, priority, assignee_id,
 * label_ids, component_ids, sprint_id, milestone_id, parent_id. Cmd/Ctrl + Enter submits.
 */
export function CreateItemDialog({ open, onOpenChange, defaults }: CreateDialogProps) {
  const { data: projects } = useProjects();
  const editable = useMemo(() => (projects ?? []).filter((p) => !p.archived_at && (p.my_role === "admin" || p.my_role === "member")), [projects]);
  const initialKey = str(defaults?.projectKey)?.toUpperCase() ?? null;
  const [projectKey, setProjectKey] = useState<string | null>(initialKey);
  const key = projectKey ?? editable[0]?.key ?? null;
  const project = editable.find((p) => p.key === key) ?? (projects ?? []).find((p) => p.key === key);
  const { data: meta } = useProjectMeta(key ?? undefined);

  const initial = (): Fields => ({
    type_id: str(defaults?.type_id),
    status_id: str(defaults?.status_id),
    priority: (str(defaults?.priority) as Priority) ?? "none",
    assignee_id: str(defaults?.assignee_id),
    label_ids: Array.isArray(defaults?.label_ids) ? (defaults!.label_ids as string[]) : [],
    component_ids: Array.isArray(defaults?.component_ids) ? (defaults!.component_ids as string[]) : [],
    story_points: typeof defaults?.story_points === "number" ? defaults.story_points : null,
    due_date: str(defaults?.due_date),
    sprint_id: str(defaults?.sprint_id),
    milestone_id: str(defaults?.milestone_id),
    parent_id: str(defaults?.parent_id),
  });
  const [f, setF] = useState<Fields>(initial);
  /** False until someone picks an assignee; until then a component's default assignee fills it in. */
  const [assigneePicked, setAssigneePicked] = useState(!!str(defaults?.assignee_id));
  const [title, setTitle] = useState(str(defaults?.title) ?? "");
  const [desc, setDesc] = useState<JSONContent | null>(null);
  const [more, setMore] = useState(false);
  const [editorKey, setEditorKey] = useState(0);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const editorRef = useRef<Editor | null>(null);
  const create = useCreateItem();
  const update = useUpdateItem();
  const staged = useStagedImages();
  /** True from pressing Create until the ticket and its images are saved. */
  const [saving, setSaving] = useState(false);
  /** Images still being added to the description: Create waits for them. */
  const [uploading, setUploading] = useState(false);
  const sheet = useItemSheet();

  // Fill in the project defaults (first "to do" status, Task type) once its config is loaded.
  const statusId = f.status_id ?? meta?.statuses.find((s) => s.category === "todo")?.id ?? meta?.statuses[0]?.id ?? null;
  const typeId =
    f.type_id ??
    (f.parent_id ? meta?.types.find((t) => t.level === "subtask" && !t.hidden)?.id : undefined) ??
    meta?.types.find((t) => t.name.toLowerCase() === "task" && !t.hidden)?.id ??
    meta?.types.find((t) => t.level === "standard" && !t.hidden)?.id ??
    null;

  const setComponents = (component_ids: string[]) => {
    const byDefault = component_ids.map((id) => meta?.components?.find((c) => c.id === id)?.default_assignee_id).find(Boolean) ?? null;
    setF({ ...f, component_ids, ...(assigneePicked ? {} : { assignee_id: byDefault }) });
  };

  const switchProject = (k: string) => {
    if (k === key) return;
    setProjectKey(k);
    // statuses, types, labels, components, sprints and milestones belong to a project
    setF((x) => ({ ...x, type_id: null, status_id: null, priority_id: undefined, label_ids: [], component_ids: [], sprint_id: null, milestone_id: null, parent_id: null, ...(assigneePicked ? {} : { assignee_id: null }) }));
  };

  useEffect(() => {
    if (open) setTimeout(() => titleRef.current?.focus(), 30);
  }, [open]);

  const submit = async () => {
    const t = title.trim();
    if (!t || !key || saving || uploading) {
      if (!t) titleRef.current?.focus();
      return;
    }
    const doc = editorRef.current?.getJSON() ?? desc;
    const description = doc && !isEmptyDoc(doc) ? doc : undefined;
    // Images in the form upload once the ticket exists; until then the ticket gets the text without them.
    const withImages = staged.pending(description);
    const first = description ? withoutLocalImages(description) : description;
    setSaving(true);
    try {
      const { item } = await create.mutateAsync({
        projectKey: key,
        title: t,
        description: first && !isEmptyDoc(first) ? first : undefined,
        type_id: typeId ?? undefined,
        status_id: statusId ?? undefined,
        priority: f.priority,
        priority_id: f.priority_id,
        assignee_id: f.assignee_id,
        label_ids: f.label_ids.length ? f.label_ids : undefined,
        component_ids: f.component_ids.length ? f.component_ids : undefined,
        story_points: f.story_points,
        due_date: f.due_date,
        sprint_id: f.sprint_id,
        milestone_id: f.milestone_id,
        parent_id: f.parent_id,
      });
      if (description && withImages) await addImages(item, description);
      staged.clear();
      toast.success(`Created ${item.key}`, {
        description: item.title,
        action: { label: "Open", onClick: () => sheet.open(item.project_key, item.number) },
      });
      if (more) {
        setTitle("");
        setDesc(null);
        setEditorKey((n) => n + 1);
        titleRef.current?.focus();
      } else onOpenChange(false);
    } catch (e) {
      toast.error(errorText(e, "Couldn't create ticket"));
    } finally {
      setSaving(false);
    }
  };

  /** Upload the form's images to the new ticket and save its full description. */
  const addImages = async (item: ItemRow, description: JSONContent) => {
    try {
      const { doc, failed } = await staged.uploadTo(description, item.id);
      await update.mutateAsync({ item, patch: { description: withoutLocalImages(doc) } });
      if (failed.length) toast.error(`${item.key} was created, but ${failed.length === 1 ? `${failed[0]} couldn't be uploaded` : `${failed.length} images couldn't be uploaded`}`);
    } catch (e) {
      toast.error(errorText(e, `${item.key} was created, but its images couldn't be added`));
    }
  };

  const autoSize = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  const points = meta?.project.estimate_type !== "none";
  const scrum = (meta?.project.method ?? project?.method) !== "kanban";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-[8%] translate-y-0 grid-cols-[minmax(0,1fr)] gap-0 overflow-visible p-0 sm:top-[12%] sm:max-w-2xl"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
            e.preventDefault();
            submit();
          }
        }}
      >
        <DialogTitle className="sr-only">New ticket</DialogTitle>
        <DialogDescription className="sr-only">Create a ticket in a project</DialogDescription>
        <div className="flex items-center gap-1.5 px-4 pt-4 text-sm">
          <Picker
            placeholder="Project…"
            value={key}
            onChange={(v) => v && switchProject(v as string)}
            options={editable.map((p) => ({ value: p.key, label: p.name, hint: p.key, keywords: [p.key], icon: <ProjectIcon project={p} className="size-4 text-[8px]" /> }))}
            trigger={
              <PropButton
                variant="chip"
                icon={project ? <ProjectIcon project={project} className="size-4 text-[8px]" /> : null}
                label={project ? project.key : "Pick a project"}
                className="font-medium"
              />
            }
          />
          <ChevronRight className="size-3.5 text-muted-foreground" />
          <TypePicker meta={meta} value={typeId} onChange={(type_id) => setF({ ...f, type_id })} variant="chip" />
          <span className="ml-auto text-xs text-muted-foreground">New ticket</span>
        </div>
        <div className="px-4 pt-3">
          <textarea
            ref={(el) => {
              titleRef.current = el;
              autoSize(el);
            }}
            rows={1}
            value={title}
            maxLength={500}
            onChange={(e) => {
              setTitle(e.target.value.replace(/\n/g, " "));
              autoSize(e.target);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.metaKey && !e.ctrlKey) {
                e.preventDefault();
                editorRef.current?.commands.focus("end");
              }
            }}
            placeholder="Ticket title"
            aria-label="Title"
            className="block w-full resize-none bg-transparent text-lg font-semibold tracking-tight outline-none placeholder:text-muted-foreground/60"
          />
          <RichTextEditor
            key={editorKey}
            editorRef={editorRef}
            onChange={setDesc}
            onSubmit={submit}
            onUploadImage={staged.stage}
            onUploadingChange={setUploading}
            toolbar="fixed"
            placeholder="Add a description… Type / for tables and images, @ to mention, # to link a ticket"
            className="mt-2 max-h-[45vh] min-h-[5lh] overflow-y-auto rounded-md border px-2.5 pb-2"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 px-4 pt-3 pb-4">
          <StatusPicker meta={meta} value={statusId} onChange={(status_id) => setF({ ...f, status_id })} variant="chip" />
          <PriorityPicker value={f.priority} priorityId={f.priority_id} projectId={project?.id} onChange={(v) => setF({ ...f, priority: v.priority, priority_id: v.priority_id })} variant="chip" />
          <AssigneePicker
            value={f.assignee_id}
            onChange={(assignee_id) => {
              setAssigneePicked(true);
              setF({ ...f, assignee_id });
            }}
            variant="chip"
          />
          {key ? <LabelsPicker meta={meta} projectKey={key} value={f.label_ids} onChange={(label_ids) => setF({ ...f, label_ids })} variant="chip" /> : null}
          {meta?.components?.length ? <ComponentsPicker meta={meta} value={f.component_ids} onChange={setComponents} variant="chip" /> : null}
          {points ? <PointsPicker meta={meta} value={f.story_points} onChange={(story_points) => setF({ ...f, story_points })} variant="chip" /> : null}
          <DatePicker value={f.due_date} onChange={(due_date) => setF({ ...f, due_date })} variant="chip" />
          {scrum && meta?.sprints.some((s) => s.state !== "closed") ? <SprintPicker meta={meta} value={f.sprint_id} onChange={(sprint_id) => setF({ ...f, sprint_id })} variant="chip" /> : null}
          {meta?.milestones.some((m) => m.state === "open") ? (
            <MilestonePicker meta={meta} value={f.milestone_id} onChange={(milestone_id) => setF({ ...f, milestone_id })} variant="chip" />
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t bg-muted/30 px-4 py-3">
          <label className="flex cursor-pointer items-center gap-2 text-ui whitespace-nowrap text-muted-foreground select-none">
            <Switch checked={more} onCheckedChange={setMore} />
            Create more
          </label>
          <div className="ml-auto flex items-center gap-1">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <PendingButton size="sm" onClick={submit} disabled={!title.trim() || !key || uploading} pending={saving} className={cn("gap-2")}>
              Create ticket
              <span className="hidden items-center gap-0.5 sm:inline-flex">
                <Kbd className="bg-primary-foreground/15 text-primary-foreground">⌘</Kbd>
                <Kbd className="bg-primary-foreground/15 text-primary-foreground">↵</Kbd>
              </span>
            </PendingButton>
          </div>
        </div>
        {!editable.length && projects ? (
          <p className="border-t px-4 py-3 text-sm text-muted-foreground">You don&apos;t have a project you can add tickets to yet.</p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
