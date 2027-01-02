"use client";

import { AlarmClock, AtSign, Bell, CircleDot, Hand, MailWarning, MessageSquare, UserPlus, Workflow, Zap } from "lucide-react";
import type { ReactNode } from "react";
import { notificationVerb } from "@/lib/shared/notification-prefs";

/** Verb phrase for a notification ("mentioned you in", "changed the title of"). */
export function notificationText(kind: string, changes?: readonly string[] | null): string {
  return kind === "email_failing" ? "paused notification emails" : notificationVerb(kind, changes);
}

/** "Workloop · Auto assign": what a flow's notices are signed with. */
export function flowActor(detail?: string | null): string {
  return detail ? `Workloop · ${detail}` : "Workloop";
}

/** Whether a flow sent the notice (it gets the flow's icon instead of a person's picture). */
export function fromFlow(n: { kind: string; actor_label?: string | null; actor_id?: string | null }): boolean {
  return !n.actor_id && (n.actor_label === "automation" || n.kind === "approval" || n.kind.startsWith("automation_"));
}

/** Who a notice is from: a person, a flow ("Workloop · flow name"), or Workloop itself for notices like "emails paused". */
export function noticeActor(n: { kind: string; actor_name?: string | null; actor_label?: string | null; actor_detail?: string | null; actor_id?: string | null }): string {
  if (n.actor_label === "automation" && !n.actor_id) return flowActor(n.actor_detail);
  if (n.kind === "approval" || n.kind.startsWith("automation_")) return "Workloop";
  return n.kind === "email_failing" ? "Workloop" : (n.actor_name ?? "Workloop");
}

export function notificationIcon(kind: string): ReactNode {
  const cls = "size-3";
  switch (kind) {
    case "assigned":
      return <UserPlus className={cls} />;
    case "mentioned":
      return <AtSign className={cls} />;
    case "commented":
      return <MessageSquare className={cls} />;
    case "watched_changed":
      return <CircleDot className={cls} />;
    case "email_failing":
      return <MailWarning className={cls} />;
    case "due_soon":
      return <AlarmClock className={cls} />;
    case "approval":
      return <Hand className={cls} />;
    case "automation_message":
      return <Zap className={cls} />;
    case "automation_loop":
    case "automation_busy":
    case "automation_failed":
      return <Workflow className={cls} />;
    default:
      return <Bell className={cls} />;
  }
}

/** Day bucket label for grouping the inbox. */
export function dayLabel(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return "This week";
  return d.toLocaleDateString(undefined, { month: "long", year: d.getFullYear() === now.getFullYear() ? undefined : "numeric" });
}
