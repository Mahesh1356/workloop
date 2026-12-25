"use client";

import { AtSign, Bell, CircleDot, MailWarning, MessageSquare, UserPlus } from "lucide-react";
import type { ReactNode } from "react";

/** Verb phrase for a notification kind ("mentioned you in"). */
export function notificationText(kind: string): string {
  switch (kind) {
    case "assigned":
      return "assigned you";
    case "mentioned":
      return "mentioned you in";
    case "commented":
      return "commented on";
    case "watched_changed":
      return "updated";
    case "email_failing":
      return "paused notification emails";
    default:
      return "updated";
  }
}

/** Who a notice is from: a person, or Workloop itself for notices like "emails paused". */
export function noticeActor(n: { kind: string; actor_name?: string | null }): string {
  return n.kind === "email_failing" ? "Workloop" : (n.actor_name ?? "Someone");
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
