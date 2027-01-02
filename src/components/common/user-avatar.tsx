"use client";

import { Monitor, Zap } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarUrl } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";

/** Distinct but desaturated hues (oklch L 0.5, C 0.07): white initials stay >= 4.5:1. */
const COLORS = [
  "bg-[oklch(0.5_0.07_245)]",
  "bg-[oklch(0.5_0.07_295)]",
  "bg-[oklch(0.5_0.07_160)]",
  "bg-[oklch(0.5_0.07_65)]",
  "bg-[oklch(0.5_0.07_15)]",
  "bg-[oklch(0.5_0.07_270)]",
  "bg-[oklch(0.5_0.07_195)]",
  "bg-[oklch(0.5_0.07_335)]",
];

export function initials(name: string | null | undefined) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase() || "?";
}

const HUES = [245, 295, 160, 65, 15, 270, 195, 335];

function indexFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % COLORS.length;
}

function colorFor(id: string) {
  return COLORS[indexFor(id)];
}

/** A person's colour (same hue as their avatar), brighter for bars and legends. */
export function personColor(id: string): string {
  return `oklch(0.6 0.13 ${HUES[indexFor(id) % HUES.length]})`;
}

export function UserAvatar({
  user,
  className,
  size = "sm",
}: {
  user: { user_id?: string; display_name?: string | null; avatar_path?: string | null } | null | undefined;
  className?: string;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  const s = { xs: "size-5 text-[9px]", sm: "size-6 text-3xs", md: "size-8 text-xs", lg: "size-12 text-base" }[size];
  if (!user) {
    return <span className={cn("inline-flex shrink-0 rounded-full border border-dashed border-muted-foreground/40", s, className)} role="img" aria-label="Unassigned" />;
  }
  return (
    <Avatar className={cn(s, className)}>
      {user.avatar_path ? <AvatarImage src={avatarUrl(user.avatar_path)} alt="" /> : null}
      <AvatarFallback className={cn("font-medium text-white", colorFor(user.user_id ?? user.display_name ?? "x"))}>
        {initials(user.display_name)}
      </AvatarFallback>
    </Avatar>
  );
}

const SYSTEM_SIZE = { xs: "size-5 [&_svg]:size-3", sm: "size-6 [&_svg]:size-3.5", md: "size-8 [&_svg]:size-4", lg: "size-12 [&_svg]:size-6" } as const;

/** Changes made by Workloop itself (no person): a monitor on a light grey circle. */
export function SystemAvatar({ className, size = "sm" }: { className?: string; size?: "xs" | "sm" | "md" | "lg" }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground", SYSTEM_SIZE[size], className)} title="Workloop" aria-label="Workloop">
      <Monitor aria-hidden />
    </span>
  );
}

/** A flow's picture: a lightning mark on a soft violet tile, the colour flows use. */
export function FlowAvatar({ className, size = "sm" }: { className?: string; size?: "xs" | "sm" | "md" | "lg" }) {
  return (
    <span className={cn("wl-tile inline-flex shrink-0 items-center justify-center rounded-full [--tint:var(--tone-violet)]", SYSTEM_SIZE[size], className)} title="Workloop flow" aria-label="Workloop flow" data-testid="flow-avatar">
      <Zap aria-hidden />
    </span>
  );
}

/** Who did something: the person's avatar, or the system avatar when no person did it. */
export function ActorAvatar({
  actor,
  className,
  size = "sm",
}: {
  actor: { user_id?: string; display_name?: string | null; avatar_path?: string | null } | null | undefined;
  className?: string;
  size?: "xs" | "sm" | "md" | "lg";
}) {
  return actor ? <UserAvatar user={actor} size={size} className={className} /> : <SystemAvatar size={size} className={className} />;
}
