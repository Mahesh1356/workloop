"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { avatarUrl } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";

const COLORS = ["bg-sky-700", "bg-violet-700", "bg-emerald-700", "bg-amber-700", "bg-rose-700", "bg-indigo-700", "bg-teal-700", "bg-fuchsia-700"];

export function initials(name: string | null | undefined) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase() || "?";
}

function colorFor(id: string) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return COLORS[h % COLORS.length];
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
  const s = { xs: "size-5 text-[9px]", sm: "size-6 text-[10px]", md: "size-8 text-xs", lg: "size-12 text-base" }[size];
  if (!user) {
    return <span className={cn("inline-flex shrink-0 rounded-full border border-dashed border-muted-foreground/40", s, className)} aria-label="Unassigned" />;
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
