"use client";

import type { ReactNode } from "react";
import { ArrowRight, CircleDot, Component, Link2, Paperclip, Pencil, Plus, Tag, Trash2, Undo2, UserRound, FileText, GitBranch, ClipboardList } from "lucide-react";
import { PRIORITY_META, StatusIcon } from "@/components/common/item-meta";
import { SystemAvatar, UserAvatar } from "@/components/common/user-avatar";
import type { PersonLite } from "@/lib/client/types";
import { formatMoment, formatPlainDate, relativeTime } from "@/lib/shared/dates";
import type { Activity, Priority, ProjectMeta } from "./types";

type Ctx = { meta: ProjectMeta | undefined; people: PersonLite[] | undefined };

const SKIP_KEYS = new Set(["rank", "completed_at", "number", "project_id", "id", "created_at", "reporter_id", "deleted_at"]);

function personLabel(ctx: Ctx, id: unknown) {
  if (!id) return null;
  return ctx.people?.find((p) => p.user_id === id)?.display_name ?? "someone";
}

function B({ children }: { children: ReactNode }) {
  return <span className="font-medium text-foreground">{children}</span>;
}

function statusChip(ctx: Ctx, id: unknown) {
  const s = ctx.meta?.statuses.find((x) => x.id === id);
  if (!s) return <B>a removed status</B>;
  return (
    <span className="inline-flex items-center gap-1 align-middle font-medium text-foreground">
      <StatusIcon category={s.category} color={s.color} className="size-3.5" />
      {s.name}
    </span>
  );
}

/** One human sentence per changed field ("changed status from To do to In progress"). */
function describeField(ctx: Ctx, key: string, before: unknown, after: unknown): ReactNode | null {
  switch (key) {
    case "status_id":
      return (
        <>
          changed status from {statusChip(ctx, before)} to {statusChip(ctx, after)}
        </>
      );
    case "assignee_id":
      if (!after) return <>removed the assignee {before ? <B>{personLabel(ctx, before)}</B> : null}</>;
      if (!before) return <>assigned it to <B>{personLabel(ctx, after)}</B></>;
      return (
        <>
          changed the assignee from <B>{personLabel(ctx, before)}</B> to <B>{personLabel(ctx, after)}</B>
        </>
      );
    case "priority":
      return (
        <>
          set priority to <B>{PRIORITY_META[(after as Priority) ?? "none"]?.label ?? String(after)}</B>
        </>
      );
    case "title":
      return (
        <>
          renamed it to <B>“{String(after ?? "")}”</B>
        </>
      );
    case "description":
      return <>updated the description</>;
    case "type_id":
      return (
        <>
          changed the type to <B>{ctx.meta?.types.find((t) => t.id === after)?.name ?? "another type"}</B>
        </>
      );
    case "sprint_id":
      return after ? (
        <>
          moved it to <B>{ctx.meta?.sprints.find((s) => s.id === after)?.name ?? "a sprint"}</B>
        </>
      ) : (
        <>moved it to the backlog</>
      );
    case "milestone_id":
      return after ? (
        <>
          added it to milestone <B>{ctx.meta?.milestones.find((s) => s.id === after)?.name ?? "a milestone"}</B>
        </>
      ) : (
        <>removed the milestone</>
      );
    case "story_points":
      return after == null ? <>removed the estimate</> : <>estimated it at <B>{String(after)} points</B></>;
    case "due_date":
      return after ? <>set the due date to <B>{formatPlainDate(String(after), { month: "short", day: "numeric", year: "numeric" })}</B></> : <>removed the due date</>;
    case "start_date":
      return after ? <>set the start date to <B>{formatPlainDate(String(after), { month: "short", day: "numeric", year: "numeric" })}</B></> : <>removed the start date</>;
    case "parent_id":
      return after ? <>set a parent ticket</> : <>removed the parent ticket</>;
    case "is_blocked":
      return after ? <>marked it as <B>blocked</B></> : <>marked it as unblocked</>;
    case "pr_url":
      return after ? <>linked a pull request</> : <>removed the pull request link</>;
    default:
      return null;
  }
}

export type ActivityLine = { id: string; at: string; actorId: string | null; actorLabel?: string | null; icon: ReactNode; text: ReactNode };

/** Turn raw activity rows into display lines (empty array when nothing is worth showing). */
export function activityLines(a: Activity, ctx: Ctx): ActivityLine[] {
  const base = { at: a.created_at, actorId: a.actor_id, actorLabel: a.actor_label ?? (a.action === "github" ? "github" : null) };
  const icon = (n: ReactNode) => <span className="flex size-5 items-center justify-center rounded-full bg-muted text-muted-foreground [&_svg]:size-3">{n}</span>;
  if (a.entity_type === "work_items") {
    if (a.action === "insert") return [{ id: a.id, ...base, icon: icon(<Plus />), text: <>created the ticket</> }];
    if (a.action === "trash") return [{ id: a.id, ...base, icon: icon(<Trash2 />), text: <>moved it to Trash</> }];
    if (a.action === "restore") return [{ id: a.id, ...base, icon: icon(<Undo2 />), text: <>restored it from Trash</> }];
    if (a.action !== "update") return [];
    const keys = Object.keys(a.after ?? {}).filter((k) => !SKIP_KEYS.has(k));
    if (!keys.length && (a.summary ?? "").includes("description")) keys.push("description");
    return keys
      .map((k, i) => {
        const text = describeField(ctx, k, a.before?.[k], a.after?.[k]);
        if (!text) return null;
        const ic =
          k === "status_id" ? <CircleDot /> : k === "assignee_id" ? <UserRound /> : k === "pr_url" ? <Link2 /> : k === "title" || k === "description" ? <Pencil /> : <ArrowRight />;
        return { id: `${a.id}-${i}`, ...base, icon: icon(ic), text };
      })
      .filter(Boolean) as ActivityLine[];
  }
  if (a.entity_type === "work_item_labels") {
    const lid = (a.after?.label_id ?? a.before?.label_id) as string | undefined;
    const l = ctx.meta?.labels.find((x) => x.id === lid);
    const name = <B>{l?.name ?? "a label"}</B>;
    if (a.action === "insert") return [{ id: a.id, ...base, icon: icon(<Tag />), text: <>added label {name}</> }];
    if (a.action === "delete") return [{ id: a.id, ...base, icon: icon(<Tag />), text: <>removed label {name}</> }];
    return [];
  }
  if (a.entity_type === "work_item_components") {
    const cid = (a.after?.component_id ?? a.before?.component_id) as string | undefined;
    const name = <B>{ctx.meta?.components?.find((x) => x.id === cid)?.name ?? "a removed component"}</B>;
    if (a.action === "insert") return [{ id: a.id, ...base, icon: icon(<Component />), text: <>added component {name}</> }];
    if (a.action === "delete") return [{ id: a.id, ...base, icon: icon(<Component />), text: <>removed component {name}</> }];
    return [];
  }
  if (a.entity_type === "work_item_links") {
    if (a.action === "insert") return [{ id: a.id, ...base, icon: icon(<Link2 />), text: <>linked another ticket</> }];
    if (a.action === "delete") return [{ id: a.id, ...base, icon: icon(<Link2 />), text: <>removed a link</> }];
    return [];
  }
  if (a.entity_type === "attachments" && a.action === "insert") {
    return [{ id: a.id, ...base, icon: icon(<Paperclip />), text: <>attached <B>{String(a.after?.file_name ?? "a file")}</B></> }];
  }
  if (a.entity_type === "attachments" && a.action === "trash") {
    const what = String(a.after?.mime ?? "").startsWith("image/") ? "an image" : "a file";
    const note = a.after?.note ? String(a.after.note) : "";
    return [{ id: a.id, ...base, icon: icon(<Paperclip />), text: <>removed {what} <B>{String(a.after?.file_name ?? "")}</B>{note ? <>: {note}</> : null}</> }];
  }
  if (a.entity_type === "attachment_links" && (a.action === "insert" || a.action === "delete")) {
    return [{ id: a.id, ...base, icon: icon(<Link2 />), text: a.action === "insert" ? <>added a file from the media library</> : <>unlinked a media library file</> }];
  }
  if (a.entity_type === "doc_links" && a.action === "insert") {
    return [{ id: a.id, ...base, icon: icon(<FileText />), text: <>linked a doc</> }];
  }
  return [];
}

export function ActivityRow({ line, people }: { line: ActivityLine; people: PersonLite[] | undefined }) {
  const actor = people?.find((p) => p.user_id === line.actorId);
  return (
    <div className="relative flex items-start gap-2.5 py-1.5 pl-0.5 text-ui text-muted-foreground">
      <span className="relative z-10 mt-px bg-background">{line.icon}</span>
      <p className="min-w-0 flex-1 leading-5">
        {actor ? (
          <span className="mr-1 inline-flex items-center gap-1 align-middle">
            <UserAvatar user={actor} size="xs" className="size-4 text-[8px]" />
            <B>{actor.display_name}</B>
          </span>
        ) : line.actorLabel === "github" || line.actorLabel === "bitbucket" ? (
          <span className="mr-1 inline-flex items-center gap-1 align-middle">
            <span className="flex size-4 items-center justify-center rounded-full bg-foreground text-background [&_svg]:size-2.5" aria-hidden>
              <GitBranch />
            </span>
            <B>{line.actorLabel === "bitbucket" ? "Bitbucket" : "GitHub"}</B>
          </span>
        ) : line.actorLabel === "form" ? (
          <span className="mr-1 inline-flex items-center gap-1 align-middle">
            <span className="flex size-4 items-center justify-center rounded-full bg-foreground text-background [&_svg]:size-2.5" aria-hidden>
              <ClipboardList />
            </span>
            <B>A form</B>
          </span>
        ) : (
          <span className="mr-1 inline-flex items-center gap-1 align-middle">
            <SystemAvatar size="xs" className="size-4 [&_svg]:size-2.5" />
            <B>Workloop</B>
          </span>
        )}{" "}
        {line.text}
        <span className="mx-1.5 text-muted-foreground/50">·</span>
        <time dateTime={line.at} title={formatMoment(line.at)} className="whitespace-nowrap">
          {relativeTime(line.at)}
        </time>
      </p>
    </div>
  );
}
