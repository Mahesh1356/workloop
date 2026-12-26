"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "@/components/app/link";
import type { JSONContent } from "@tiptap/react";
import {
  ChevronRight,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  GitPullRequest,
  Link as LinkIcon,
  Maximize2,
  MoreHorizontal,
  OctagonAlert,
  Pencil,
  Trash2,
  Undo2,
  X,
  CalendarClock,
} from "lucide-react";
import { toast } from "sonner";
import { startActionToast } from "@/lib/client/action-toast";
import { PendingButton } from "@/components/common/pending-button";
import { PendingDot, pendingClass, pendingProps } from "@/components/common/pending";
import { Button } from "@/components/ui/button";
import { ItemDetailSkeleton } from "@/components/app/skeletons";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { ProjectIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { EditorActions } from "@/components/editor/editor-actions";
import { uploadFile } from "@/lib/client/upload";
import { ApiClientError } from "@/lib/client/api";
import { usePeople } from "@/lib/client/hooks";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { withoutLocalImages } from "@/lib/shared/tiptap";
import { cn } from "@/lib/utils";
import { ActivityRow, activityLines, type ActivityLine } from "./activity";
import { CommentComposer, CommentThread, commentAnchor, commentIdFromHash } from "./comments";
import { useCommentMutations, useItem, useOlderActivity, useProjectMeta, useRestoreItem, useTrashItem, useUpdateItem, useWatch, usePendingItem } from "./hooks";
import {
  AssigneePicker,
  DatePicker,
  LabelsPicker,
  MilestonePicker,
  ParentPicker,
  PointsPicker, HoursPicker,
  PriorityPicker,
  SprintPicker,
  StatusPicker,
  TypePicker,
  personName,
} from "./pickers";
import { DocsSection, LinksSection, Section, SubtasksSection } from "./relations";
import { FileAttachments } from "@/components/files/file-attachments";
import { FormBadge, FromFormBlock } from "@/components/forms/form-source";
import { IntercomSection } from "@/components/integrations/intercom-section";
import { DevelopmentSection } from "@/components/integrations/development-section";
import type { Activity, Comment, ItemDetail, ItemPatch, ProjectMeta } from "./types";
import { fxRef } from "@/components/feedback/celebrate";

type Props = {
  projectKey: string;
  number: number;
  mode: "sheet" | "page";
  onClose?: () => void;
  /** Open another ticket (sheet navigation). */
  onOpen: (key: string, number: number) => void;
  /** Called by the "Attach" button; wire to the upload helper when it exists. */
  onAttach?: () => void;
};

/** Ticket detail used by both the side sheet and the full page. */
export function ItemDetailView({ projectKey, number, mode, onClose, onOpen, onAttach }: Props) {
  const q = useItem(projectKey, number);
  const meta = useProjectMeta(projectKey);
  const detail = q.data;

  if (q.isLoading || (!detail && !q.error))
    return (
      <ItemDetailSkeleton
        mode={mode}
        closeButton={onClose ? <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close"><X /></Button> : null}
      />
    );
  if (!detail) {
    const nf = q.error instanceof ApiClientError && (q.error.status === 404 || q.error.status === 403);
    return (
      <div className="flex h-full flex-col">
        {onClose ? (
          <div className="flex justify-end p-2">
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
              <X />
            </Button>
          </div>
        ) : null}
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <OctagonAlert />
            </EmptyMedia>
            <EmptyTitle>{nf ? "Ticket not found" : "Couldn't load this ticket"}</EmptyTitle>
            <EmptyDescription>{nf ? `${projectKey}-${number} doesn't exist, or you don't have access to it.` : (q.error as Error)?.message}</EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }
  return <Loaded detail={detail} meta={meta.data} mode={mode} onClose={onClose} onOpen={onOpen} onAttach={onAttach} />;
}

function Loaded({ detail, meta, mode, onClose, onOpen }: { detail: ItemDetail; meta: ProjectMeta | undefined } & Omit<Props, "projectKey" | "number">) {
  const { item } = detail;
  const role = meta?.project.my_role ?? detail.project.my_role;
  const canEdit = (role === "admin" || role === "member") && !item.deleted_at;
  const update = useUpdateItem();
  const set = (patch: ItemPatch) => update.mutate({ item, patch });
  const pendingFields = usePendingItem(item.id);

  const props = <PropertiesPanel detail={detail} meta={meta} canEdit={canEdit} set={set} onOpen={onOpen} />;

  return (
    <div className="flex h-full min-h-0 flex-col @container">
      <DetailHeader detail={detail} meta={meta} mode={mode} onClose={onClose} onOpen={onOpen} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {item.deleted_at ? <TrashBanner detail={detail} canRestore={role === "admin"} /> : null}
        <div className="grid grid-cols-1 @3xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-5 px-4 py-5 @lg:px-6 @3xl:px-8">
            <div ref={fxRef(item.id)} className="rounded-md">
              <TitleEditor value={item.title} disabled={!canEdit} onSave={(title) => set({ title })} pending={pendingFields.has("title")} />
            </div>
            <DescriptionEditor key={item.id} detail={detail} disabled={!canEdit} onSave={(description) => update.mutateAsync({ item, patch: { description } })} onOpen={onOpen} />
            <div className="@3xl:hidden">
              <div className="rounded-xl border bg-muted/20 p-2">{props}</div>
            </div>
            <FromFormBlock itemId={item.id} formId={item.form_id} />
            <SubtasksSection detail={detail} meta={meta} canEdit={canEdit} onOpen={onOpen} />
            <LinksSection detail={detail} canEdit={canEdit} onOpen={onOpen} />
            <FileAttachments target={{ workItemId: item.id }} canEdit={canEdit} />
            <DocsSection docs={detail.docs} />
            <DevelopmentSection itemId={item.id} itemKey={`${detail.project.key}-${item.number}`} title={item.title} prUrl={item.pr_url} canEdit={canEdit} />
            <IntercomSection itemId={item.id} canEdit={canEdit} />
            <Timeline detail={detail} meta={meta} canModerate={role === "admin"} canComment={!!role && !item.deleted_at} onOpen={onOpen} />
          </div>
          <aside className="hidden border-l bg-muted/15 @3xl:block">
            <div className="sticky top-0 p-3">{props}</div>
          </aside>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ header */

function DetailHeader({ detail, meta, mode, onClose, onOpen }: { detail: ItemDetail; meta: ProjectMeta | undefined; mode: "sheet" | "page"; onClose?: () => void; onOpen: Props["onOpen"] }) {
  const { item, parent, project } = detail;
  const watch = useWatch(item.project_key, item.number, item.id);
  const trash = useTrashItem();
  const url = typeof window !== "undefined" ? `${window.location.origin}/p/${item.project_key}/items/${item.number}` : "";
  const copy = (text: string, what: string) => {
    navigator.clipboard?.writeText(text).then(
      () => toast.success(`${what} copied`),
      () => toast.error("Couldn't copy"),
    );
  };
  const role = meta?.project.my_role ?? project.my_role;
  return (
    <div className="flex h-12 shrink-0 items-center gap-1 border-b px-3 @lg:px-4">
      <nav className="flex min-w-0 flex-1 items-center gap-1 text-ui text-muted-foreground">
        <Link href={`/p/${project.key}`} className="flex shrink-0 items-center gap-1.5 rounded px-1 py-0.5 hover:bg-accent hover:text-foreground">
          <ProjectIcon project={project} className="size-4 text-[8px]" />
          <span className="hidden @md:inline">{project.name}</span>
        </Link>
        <ChevronRight className="size-3.5 shrink-0 opacity-50" />
        {parent ? (
          <>
            <button type="button" onClick={() => onOpen(item.project_key, parent.number)} className="hidden max-w-40 truncate rounded px-1 py-0.5 hover:bg-accent hover:text-foreground @md:inline">
              {parent.key}
            </button>
            <ChevronRight className="hidden size-3.5 shrink-0 opacity-50 @md:block" />
          </>
        ) : null}
        <button type="button" className="shrink-0 rounded px-1 py-0.5 font-medium text-foreground tabular-nums hover:bg-accent" onClick={() => copy(item.key, "Key")} title="Copy key">
          {item.key}
        </button>
        {item.form_id ? <FormBadge className="ml-1" /> : null}
      </nav>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon-sm" onClick={() => copy(url, "Link")} aria-label="Copy link">
            <LinkIcon />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Copy link</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <PendingButton variant="ghost" size="icon-sm" pending={watch.isPending} onClick={() => watch.mutate(!detail.watching)} aria-label={detail.watching ? "Stop watching" : "Watch"} aria-pressed={detail.watching}>
            {detail.watching ? <Eye className="text-success" /> : <EyeOff />}
          </PendingButton>
        </TooltipTrigger>
        <TooltipContent>{detail.watching ? "Watching: you get updates" : "Watch for updates"}</TooltipContent>
      </Tooltip>
      {mode === "sheet" ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" asChild>
              <Link href={`/p/${item.project_key}/items/${item.number}`} aria-label="Open full page">
                <Maximize2 />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Open full page</TooltipContent>
        </Tooltip>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="More actions">
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onSelect={() => copy(item.key, "Key")}>
            <Copy /> Copy key
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(`${item.key} ${item.title}`, "Key and title")}>
            <Copy /> Copy key and title
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => copy(url, "Link")}>
            <LinkIcon /> Copy link
          </DropdownMenuItem>
          {(role === "admin" || role === "member") && !item.deleted_at ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  const t = startActionToast("Moving to Trash…");
                  trash.mutate(
                    { id: item.id, projectKey: item.project_key },
                    {
                      onSuccess: () => {
                        t.success(`${item.key} moved to Trash`);
                        onClose?.();
                      },
                      onError: (e) => t.error(e, "Couldn't move to Trash"),
                    },
                  );
                }}
              >
                <Trash2 /> Move to Trash
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {onClose ? (
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
          <X />
        </Button>
      ) : null}
    </div>
  );
}

function TrashBanner({ detail, canRestore }: { detail: ItemDetail; canRestore: boolean }) {
  const restore = useRestoreItem();
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-destructive/20 bg-destructive/5 px-4 py-2 text-sm text-destructive @lg:px-6">
      <Trash2 className="size-4" />
      <span className="flex-1">This ticket is in Trash. It will be deleted for good 30 days after it was trashed.</span>
      {canRestore ? (
        <PendingButton
          size="xs"
          variant="outline"
          pending={restore.isPending}
          onClick={() => {
            const t = startActionToast("Restoring…");
            restore.mutate(
              { id: detail.item.id, projectKey: detail.item.project_key },
              { onSuccess: () => t.success(`${detail.item.key} restored`), onError: (e) => t.error(e, "Couldn't restore") },
            );
          }}
        >
          <Undo2 /> Restore
        </PendingButton>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ title and description */

function TitleEditor({ value, disabled, onSave, pending }: { value: string; disabled: boolean; onSave: (t: string) => void; pending?: boolean }) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  const shown = editing ? draft : value;
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${el.scrollHeight}px`;
  }, [shown]);
  const commit = () => {
    setEditing(false);
    const t = draft.trim();
    if (t && t !== value) onSave(t);
    else setDraft(value);
  };
  return (
    <textarea
      ref={ref}
      rows={1}
      value={shown}
      readOnly={disabled}
      maxLength={500}
      aria-label="Title"
      onFocus={() => {
        setDraft(value);
        setEditing(true);
      }}
      onChange={(e) => setDraft(e.target.value.replace(/\n/g, " "))}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          (e.target as HTMLTextAreaElement).blur();
        }
        if (e.key === "Escape") {
          setDraft(value);
          setEditing(false);
          (e.target as HTMLTextAreaElement).blur();
        }
      }}
      {...pendingProps(pending)}
      className={cn(
        "-mx-1.5 block w-[calc(100%+0.75rem)] resize-none overflow-hidden rounded-md border-0 bg-transparent px-1.5 py-1 text-xl font-semibold tracking-tight outline-none hover:bg-accent/40 focus:bg-accent/40 @lg:text-2xl",
        pendingClass(pending),
      )}
    />
  );
}

function DescriptionEditor({ detail, disabled, onSave, onOpen }: { detail: ItemDetail; disabled: boolean; onSave: (d: JSONContent | null) => Promise<unknown>; onOpen: Props["onOpen"] }) {
  /** Edits not saved yet; null when the text is the saved one. */
  const [draft, setDraft] = useState<JSONContent | null>(null);
  const [saving, setSaving] = useState(false);
  /** Images still uploading: Save waits for them. */
  const [uploading, setUploading] = useState(false);
  /** Bumped by Cancel: the editor starts again from the saved text. */
  const [resetKey, setResetKey] = useState(0);
  const unsaved = useRef<{ draft: JSONContent | null; onSave: typeof onSave }>({ draft: null, onSave });
  useEffect(() => {
    unsaved.current = { draft, onSave };
  });
  // Edits that weren't saved or cancelled are kept when the panel closes or another ticket opens.
  useEffect(
    () => () => {
      const { draft: d, onSave: save } = unsaved.current;
      // An image still uploading has only a local preview, so it's left out.
      if (d) void save(withoutLocalImages(d)).catch(() => {});
    },
    [],
  );
  const leave = () => (document.activeElement as HTMLElement | null)?.blur();
  const save = async () => {
    if (!draft || saving || uploading) return;
    setSaving(true);
    try {
      await onSave(draft);
      setDraft(null);
      leave();
    } catch {
      // toasted by the mutation; the edits stay
    } finally {
      setSaving(false);
    }
  };
  const cancel = () => {
    setDraft(null);
    setResetKey((k) => k + 1);
    leave();
  };
  const openByLabel = (label: string) => {
    const m = /^([A-Z][A-Z0-9]{1,5})-(\d+)$/.exec(label);
    if (m) onOpen(m[1]!, Number(m[2]));
  };
  return (
    <div className="group/desc">
      <RichTextEditor
        key={resetKey}
        value={detail.item.description}
        readOnly={disabled}
        placeholder={disabled ? "No description" : "Add a description… Type / for tables and images, @ to mention, # to link a ticket"}
        toolbar="focus"
        onUploadImage={
          disabled
            ? undefined
            : async (file) => {
                const up = await uploadFile(file, { workItemId: detail.item.id });
                return { src: up.url, fileId: up.id };
              }
        }
        className="-mx-1.5 min-h-[5lh] rounded-md px-1.5 py-1 transition-colors hover:bg-accent/25 focus-within:bg-transparent"
        onItemMentionClick={openByLabel}
        onChange={(json, _editor, changed) => setDraft(changed ? json : null)}
        onUploadingChange={setUploading}
        onSubmit={save}
      />
      {disabled ? null : (
        <EditorActions
          className={cn("mt-2", draft ? "flex" : "hidden group-focus-within/desc:flex")}
          canSave={!!draft && !uploading}
          saving={saving}
          onSave={save}
          onCancel={cancel}
          note={uploading ? "Uploading images…" : draft ? "Unsaved changes" : null}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ properties */

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-1" data-testid={`prop-${label.toLowerCase().replace(/\s+/g, "-")}`}>
      <span className="truncate pl-2 text-ui text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function PropertiesPanel({ detail, meta, canEdit, set, onOpen }: { detail: ItemDetail; meta: ProjectMeta | undefined; canEdit: boolean; set: (p: ItemPatch) => void; onOpen: Props["onOpen"] }) {
  const { item } = detail;
  const { data: people } = usePeople();
  const reporter = personName(people, item.reporter_id);
  const d = !canEdit;
  const points = (meta?.project.estimate_type ?? detail.project.estimate_type) === "points";
  const scrum = (meta?.project.method ?? detail.project.method) === "scrum";
  const pf = usePendingItem(item.id);
  return (
    <div className="space-y-0.5">
      <div className="px-2 pt-1 pb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Properties</div>
      <Row label="Status">
        <StatusPicker meta={meta} value={item.status_id} onChange={(status_id) => set({ status_id })} disabled={d} pending={pf.has("status_id")} />
      </Row>
      <Row label="Assignee">
        <AssigneePicker value={item.assignee_id} onChange={(assignee_id) => set({ assignee_id })} disabled={d} pending={pf.has("assignee_id")} />
      </Row>
      <Row label="Priority">
        <PriorityPicker value={item.priority} priorityId={item.priority_id} projectId={item.project_id} onChange={(v) => set(v)} disabled={d} pending={pf.has("priority") || pf.has("priority_id")} />
      </Row>
      <Row label="Type">
        <TypePicker meta={meta} value={item.type_id} onChange={(type_id) => set({ type_id })} disabled={d} pending={pf.has("type_id")} />
      </Row>
      <Row label="Labels">
        <LabelsPicker meta={meta} projectKey={item.project_key} value={item.label_ids} onChange={(label_ids) => set({ label_ids })} disabled={d} pending={pf.has("label_ids")} />
      </Row>
      {points ? (
        <Row label="Estimate">
          <PointsPicker meta={meta} value={item.story_points} onChange={(story_points) => set({ story_points })} disabled={d} pending={pf.has("story_points")} />
        </Row>
      ) : null}
      <Row label="Hours">
        <HoursPicker value={item.estimate_hours} onChange={(estimate_hours) => set({ estimate_hours })} disabled={d} pending={pf.has("estimate_hours")} />
      </Row>
      {scrum ? (
        <Row label="Sprint">
          <SprintPicker meta={meta} value={item.sprint_id} onChange={(sprint_id) => set({ sprint_id })} disabled={d} pending={pf.has("sprint_id")} />
        </Row>
      ) : null}
      <Row label="Milestone">
        <MilestonePicker meta={meta} value={item.milestone_id} onChange={(milestone_id) => set({ milestone_id })} disabled={d} pending={pf.has("milestone_id")} />
      </Row>
      <Row label="Start date">
        <DatePicker label="Start date" icon={<CalendarClock className="size-4 text-muted-foreground" />} value={item.start_date} onChange={(start_date) => set({ start_date })} disabled={d} pending={pf.has("start_date")} />
      </Row>
      <Row label="Due date">
        <DatePicker label="Due date" value={item.due_date} done={item.status_category === "done"} onChange={(due_date) => set({ due_date })} disabled={d} pending={pf.has("due_date")} />
      </Row>
      <Row label="Parent">
        <div className="flex items-center gap-0.5">
          <ParentPicker
            projectKey={item.project_key}
            value={item.parent_id}
            excludeId={item.id}
            current={detail.parent ? { key: detail.parent.key, title: detail.parent.title } : null}
            onChange={(parent_id) => set({ parent_id })}
            disabled={d}
            pending={pf.has("parent_id")}
          />
          {detail.parent ? (
            <Button variant="ghost" size="icon-xs" aria-label="Open parent" onClick={() => onOpen(item.project_key, detail.parent!.number)}>
              <ExternalLink />
            </Button>
          ) : null}
        </div>
      </Row>
      <Row label="Blocked">
        <label className={cn("flex h-8 items-center gap-2 px-2 text-sm", !d && "cursor-pointer")}>
          <Switch checked={item.is_blocked} onCheckedChange={(is_blocked) => set({ is_blocked })} disabled={d} />
          <span className={item.is_blocked ? "font-medium text-destructive" : "text-muted-foreground"}>{item.is_blocked ? "Blocked" : "Not blocked"}</span>
          <PendingDot show={pf.has("is_blocked")} />
        </label>
      </Row>
      <Row label="Pull request">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <PrUrlField value={item.pr_url} disabled={d} onSave={(pr_url) => set({ pr_url })} />
          </div>
          <PendingDot show={pf.has("pr_url")} className="mr-2" />
        </div>
      </Row>
      <div className="my-2 border-t" />
      <Row label="Watchers">
        <div className="flex h-8 items-center gap-1 px-2">
          {detail.watchers.length ? (
            <div className="flex -space-x-1.5">
              {detail.watchers.slice(0, 6).map((w) => (
                <Tooltip key={w.user_id}>
                  <TooltipTrigger asChild>
                    <span>
                      <UserAvatar user={w} size="xs" className="ring-2 ring-background" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{w.display_name}</TooltipContent>
                </Tooltip>
              ))}
            </div>
          ) : (
            <span className="text-sm text-muted-foreground">Nobody</span>
          )}
          {detail.watchers.length > 6 ? <span className="text-xs text-muted-foreground">+{detail.watchers.length - 6}</span> : null}
        </div>
      </Row>
      <Row label="Reporter">
        <div className="flex h-8 items-center gap-2 px-2 text-sm">
          <UserAvatar user={reporter} size="xs" />
          <span className="truncate">{reporter?.display_name ?? (item.form_id && !item.reporter_id ? "Public visitor (form)" : "Unknown")}</span>
        </div>
      </Row>
      <Row label="Created">
        <span className="block px-2 text-sm text-muted-foreground" title={formatMoment(item.created_at)}>
          {relativeTime(item.created_at)}
        </span>
      </Row>
      <Row label="Updated">
        <span className="block px-2 text-sm text-muted-foreground" title={formatMoment(item.updated_at)}>
          {relativeTime(item.updated_at)}
        </span>
      </Row>
    </div>
  );
}

function PrUrlField({ value, disabled, onSave }: { value: string | null; disabled: boolean; onSave: (v: string | null) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value ?? "");
  if (editing) {
    return (
      <form
        className="px-1"
        onSubmit={(e) => {
          e.preventDefault();
          const v = draft.trim();
          if (v && !/^https?:\/\/\S+$/i.test(v)) {
            toast.error("Paste a full link starting with https://");
            return;
          }
          setEditing(false);
          if ((v || null) !== value) onSave(v || null);
        }}
      >
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => e.currentTarget.form?.requestSubmit()}
          onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
          placeholder="https://github.com/…/pull/42"
          className="h-8 w-full rounded-md border bg-background px-2 text-sm outline-none focus:ring-2 focus:ring-ring/40"
        />
      </form>
    );
  }
  if (value) {
    let label = value;
    try {
      const u = new URL(value);
      const m = /\/pull\/(\d+)/.exec(u.pathname);
      label = m ? `${u.pathname.split("/")[2] ?? u.host} #${m[1]}` : u.host + u.pathname;
    } catch {
      /* keep raw */
    }
    return (
      <div className="group flex h-8 items-center gap-1 px-2">
        <GitPullRequest className="size-4 shrink-0 text-success" />
        <a href={value} target="_blank" rel="noopener noreferrer nofollow" className="truncate text-sm text-primary hover:underline">
          {label}
        </a>
        {!disabled ? (
          <Button variant="ghost" size="icon-xs" className="ml-auto opacity-0 group-hover:opacity-100 max-sm:opacity-60" aria-label="Edit pull request link" onClick={() => (setDraft(value), setEditing(true))}>
            <Pencil />
          </Button>
        ) : null}
      </div>
    );
  }
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => (setDraft(""), setEditing(true))}
      className="flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-muted-foreground hover:bg-accent disabled:hover:bg-transparent"
    >
      <GitPullRequest className="size-4" /> {disabled ? "None" : "Add link"}
    </button>
  );
}

/* ------------------------------------------------------------------ comments + activity */

type Entry = { kind: "comment"; at: string; comment: Comment; replies: Comment[] } | { kind: "activity"; at: string; line: ActivityLine };

function Timeline({ detail, meta, canModerate, canComment, onOpen }: { detail: ItemDetail; meta: ProjectMeta | undefined; canModerate: boolean; canComment: boolean; onOpen: Props["onOpen"] }) {
  const { item } = detail;
  const { data: people } = usePeople();
  const m = useCommentMutations(item.project_key, item.number, item.id);
  const ticketUrl = typeof window !== "undefined" ? `${window.location.origin}/p/${item.project_key}/items/${item.number}` : "";
  // Images in comments are stored as the ticket's attachments, like images in the description.
  const uploadImage = async (file: File) => {
    const up = await uploadFile(file, { workItemId: item.id });
    return { src: up.url, fileId: up.id };
  };
  const older = useOlderActivity(item.id);
  const [extra, setExtra] = useState<Activity[]>([]);
  const [hasMore, setHasMore] = useState(detail.activity_has_more);
  const [chosenFilter, setFilter] = useState<"all" | "comments" | "activity">("all");

  // A link to one comment (…/items/12#comment-<id>): scroll to it and mark it for a moment.
  // Only the ticket the address belongs to reacts (not another ticket open in the side panel).
  // The address is read with useSyncExternalStore, which checks it again when it starts
  // listening, so a #comment change made while the page was still loading isn't missed.
  const hash = useSyncExternalStore(subscribeToHash, readHash, noHash);
  const onThisTicket = typeof window !== "undefined" && window.location.pathname === `/p/${item.project_key}/items/${item.number}`;
  const linked = onThisTicket ? commentIdFromHash(hash) : null;
  // The link that has had its moment; it stays in the address but isn't marked again.
  const [shown, setShown] = useState<string | null>(null);
  const target = linked && linked !== shown ? linked : null;
  const targetFound = !!target && detail.comments.some((c) => c.id === target);
  // Comments are hidden under the "Activity" filter; show them while pointing at one.
  const filter = targetFound && chosenFilter === "activity" ? "all" : chosenFilter;
  useEffect(() => {
    if (!target) return;
    if (!targetFound) {
      toast.info("That comment isn't here any more", { description: "It may have been deleted." });
      const t = setTimeout(() => setShown(target), 0);
      return () => clearTimeout(t);
    }
    const frame = requestAnimationFrame(() =>
      document.getElementById(commentAnchor(target))?.scrollIntoView({ behavior: "smooth", block: "center" }),
    );
    const t = setTimeout(() => setShown(target), 3000);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(t);
    };
  }, [target, targetFound]);

  const entries = useMemo(() => {
    const ctx = { meta, people };
    const seen = new Set<string>();
    const acts = [...detail.activity, ...extra].filter((a) => (seen.has(a.id) ? false : (seen.add(a.id), true)));
    // Replies sit under their comment, oldest first. A reply whose comment was deleted
    // stands on its own.
    const ids = new Set(detail.comments.map((c) => c.id));
    const replies = new Map<string, Comment[]>();
    for (const c of detail.comments) {
      if (c.parent_id && ids.has(c.parent_id)) replies.set(c.parent_id, [...(replies.get(c.parent_id) ?? []), c]);
    }
    const byTime = (a: { created_at: string }, b: { created_at: string }) => (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0);
    const list: Entry[] = [
      ...(filter !== "activity"
        ? detail.comments
            .filter((c) => !c.parent_id || !ids.has(c.parent_id))
            .map((c) => ({ kind: "comment" as const, at: c.created_at, comment: c, replies: (replies.get(c.id) ?? []).sort(byTime) }))
        : []),
      ...(filter !== "comments" ? acts.flatMap((a) => activityLines(a, ctx)).map((line) => ({ kind: "activity" as const, at: line.at, line })) : []),
    ];
    // Newest first (WL-13): the latest change or comment is at the top, under the comment box.
    return list.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  }, [detail.activity, detail.comments, extra, meta, people, filter]);

  const openByLabel = (label: string) => {
    const mm = /^([A-Z][A-Z0-9]{1,5})-(\d+)$/.exec(label);
    if (mm) onOpen(mm[1]!, Number(mm[2]));
  };

  const loadOlder = async () => {
    const all = [...detail.activity, ...extra];
    const last = all[all.length - 1];
    if (!last) return;
    const r = await older.mutateAsync(last.created_at);
    setExtra((e) => [...e, ...r.activity]);
    setHasMore(r.has_more);
  };

  return (
    <Section
      title="Activity"
      actions={
        <div className="flex rounded-md border p-0.5 text-xs">
          {(["all", "comments", "activity"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={cn("rounded px-2 py-0.5 capitalize transition-colors", filter === f ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {f}
            </button>
          ))}
        </div>
      }
    >
      {canComment ? <CommentComposer m={m} onUploadImage={uploadImage} className="mb-3" /> : null}
      <div className="relative">
        <div className="absolute top-2 bottom-2 left-[11px] w-px bg-border" aria-hidden />
        {entries.length === 0 ? <p className="relative bg-background py-2 pl-8 text-ui text-muted-foreground">No {filter === "all" ? "activity" : filter} yet.</p> : null}
        {entries.map((e) =>
          e.kind === "comment" ? (
            <CommentThread
              key={`c-${e.comment.id}`}
              comment={e.comment}
              replies={e.replies}
              m={m}
              canModerate={canModerate}
              canReply={canComment}
              onItemMention={openByLabel}
              onUploadImage={uploadImage}
              ticketUrl={ticketUrl}
              highlightedId={targetFound ? target : null}
            />
          ) : (
            <ActivityRow key={`a-${e.line.id}`} line={e.line} people={people} />
          ),
        )}
      </div>
      {hasMore && filter !== "comments" ? (
        <Button variant="ghost" size="xs" className="mt-1 text-muted-foreground" onClick={loadOlder} disabled={older.isPending}>
          {older.isPending ? "Loading…" : "Show older activity"}
        </Button>
      ) : null}
    </Section>
  );
}

// The address's #… part, for comment links. Back and forward fire popstate, not hashchange.
function subscribeToHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
  };
}
const readHash = () => window.location.hash;
const noHash = () => "";
