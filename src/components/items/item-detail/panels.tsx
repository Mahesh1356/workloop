"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { JSONContent } from "@tiptap/react";
import { ExternalLink, CalendarClock } from "lucide-react";
import { PendingDot } from "@/components/common/pending";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { UserAvatar } from "@/components/common/user-avatar";
import { RichTextEditor } from "@/components/editor/rich-text-editor";
import { EditorActions } from "@/components/editor/editor-actions";
import { uploadFile } from "@/lib/client/upload";
import { usePeople } from "@/lib/client/hooks";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { withoutLocalImages } from "@/lib/shared/tiptap";
import { cn } from "@/lib/utils";
import { usePendingItem } from "../hooks";
import {
  AssigneePicker,
  ComponentsPicker,
  DatePicker,
  LabelsPicker,
  MilestonePicker,
  ParentPicker,
  PointsPicker,
  HoursPicker,
  PriorityPicker,
  SprintPicker,
  StatusPicker,
  TypePicker,
  personName,
} from "../pickers";
import { DevelopmentBlock } from "@/components/integrations/development-section";
import { TimeTrackingBlock } from "@/components/time/time-tracking";
import type { ItemDetail, ItemPatch, ProjectMeta } from "../types";
import type { Props } from "./main";

export function DescriptionEditor({
  detail,
  disabled,
  onSave,
  onOpen,
}: {
  detail: ItemDetail;
  disabled: boolean;
  onSave: (d: JSONContent | null) => Promise<unknown>;
  onOpen: Props["onOpen"];
}) {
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
      // Failure is toasted by the update mutation (errorLabel above), even after this panel closes.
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
        className={cn(
          "-mx-3 min-h-[5lh] rounded-lg border border-transparent px-3 py-2 transition-colors",
          !disabled && "hover:bg-accent/25 focus-within:border-input focus-within:bg-background focus-within:shadow-xs focus-within:hover:bg-background",
          "[&>[role=toolbar]]:-mx-3 [&>[role=toolbar]]:-mt-2 [&>[role=toolbar]]:rounded-t-lg [&>[role=toolbar]]:px-2",
        )}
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

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[96px_minmax(0,1fr)] items-center gap-1" data-testid={`prop-${label.toLowerCase().replace(/\s+/g, "-")}`}>
      <span className="truncate pl-2 text-ui text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function PropertiesPanel({
  detail,
  meta,
  canEdit,
  set,
  onOpen,
}: {
  detail: ItemDetail;
  meta: ProjectMeta | undefined;
  canEdit: boolean;
  set: (p: ItemPatch) => void;
  onOpen: Props["onOpen"];
}) {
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
        <PriorityPicker
          value={item.priority}
          priorityId={item.priority_id}
          projectId={item.project_id}
          onChange={(v) => set(v)}
          disabled={d}
          pending={pf.has("priority") || pf.has("priority_id")}
        />
      </Row>
      <Row label="Type">
        <TypePicker meta={meta} value={item.type_id} onChange={(type_id) => set({ type_id })} disabled={d} pending={pf.has("type_id")} />
      </Row>
      <Row label="Labels">
        <LabelsPicker
          meta={meta}
          projectKey={item.project_key}
          value={item.label_ids}
          onChange={(label_ids) => set({ label_ids })}
          disabled={d}
          pending={pf.has("label_ids")}
        />
      </Row>
      <Row label="Components">
        <ComponentsPicker
          meta={meta}
          value={item.component_ids}
          onChange={(component_ids) => set({ component_ids })}
          disabled={d}
          pending={pf.has("component_ids")}
        />
      </Row>
      {points ? (
        <Row label="Estimate">
          <PointsPicker
            meta={meta}
            value={item.story_points}
            onChange={(story_points) => set({ story_points })}
            disabled={d}
            pending={pf.has("story_points")}
          />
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
        <MilestonePicker
          meta={meta}
          value={item.milestone_id}
          onChange={(milestone_id) => set({ milestone_id })}
          disabled={d}
          pending={pf.has("milestone_id")}
        />
      </Row>
      <Row label="Start date">
        <DatePicker
          label="Start date"
          icon={<CalendarClock className="size-4 text-muted-foreground" />}
          value={item.start_date}
          onChange={(start_date) => set({ start_date })}
          disabled={d}
          pending={pf.has("start_date")}
        />
      </Row>
      <Row label="Due date">
        <DatePicker
          label="Due date"
          value={item.due_date}
          done={item.status_category === "done"}
          onChange={(due_date) => set({ due_date })}
          disabled={d}
          pending={pf.has("due_date")}
        />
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
          <Switch checked={item.is_blocked} onCheckedChange={(is_blocked) => set({ is_blocked })} disabled={d} aria-label="Blocked" />
          <span className={item.is_blocked ? "font-medium text-destructive" : "text-muted-foreground"}>{item.is_blocked ? "Blocked" : "Not blocked"}</span>
          <PendingDot show={pf.has("is_blocked")} />
        </label>
      </Row>
      <DevelopmentBlock
        itemId={item.id}
        itemKey={`${detail.project.key}-${item.number}`}
        title={item.title}
        prUrl={item.pr_url}
        canEdit={canEdit}
        onSavePrUrl={(pr_url) => set({ pr_url })}
        prUrlPending={pf.has("pr_url")}
      />
      <TimeTrackingBlock
        itemId={item.id}
        statusKey={`${item.status_id}:${item.assignee_id ?? ""}`}
        estimateHours={item.estimate_hours == null ? null : Number(item.estimate_hours)}
      />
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

/* ------------------------------------------------------------------ comments + activity */
