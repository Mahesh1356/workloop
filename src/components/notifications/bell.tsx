"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "@/components/app/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Inbox, Settings2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PendingButton } from "@/components/common/pending-button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ActorAvatar, FlowAvatar } from "@/components/common/user-avatar";
import { useMarkRead, useNotifications } from "@/components/items/hooks";
import { inboxPanel } from "./inbox-panel";
import { useItemSheet } from "@/components/items/item-sheet";
import { notificationIcon, noticeActor, fromFlow, notificationText } from "@/components/items/notifications";
import type { Notification } from "@/components/items/types";
import { useMe } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { prefersReducedMotion } from "@/components/feedback/celebrate";
import { useLiveStatus } from "./live";

/** Top-bar bell: unread badge (bumps when it grows) and a popover with the latest notifications. */
export function NotificationsBell({ className }: { className?: string }) {
  const { data: me } = useMe();
  const unread = me?.unreadNotifications ?? 0;
  const [open, setOpen] = useState(false);
  const badge = useRef<HTMLSpanElement>(null);
  const icon = useRef<SVGSVGElement>(null);
  const prev = useRef(unread);

  useEffect(() => {
    const grew = unread > prev.current;
    prev.current = unread;
    if (!grew || prefersReducedMotion()) return;
    badge.current?.animate(
      [{ transform: "scale(0.4)", opacity: 0.4 }, { transform: "scale(1.25)", opacity: 1, offset: 0.55 }, { transform: "scale(1)", opacity: 1 }],
      { duration: 380, easing: "cubic-bezier(.22,1,.36,1)" },
    );
    icon.current?.animate(
      [{ transform: "rotate(0)" }, { transform: "rotate(14deg)" }, { transform: "rotate(-10deg)" }, { transform: "rotate(6deg)" }, { transform: "rotate(0)" }],
      { duration: 520, easing: "ease-out" },
    );
  }, [unread]);

  const label = unread ? `Notifications, ${unread} unread` : "Notifications";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={label} className={cn("relative", className)}>
              <Bell ref={icon} className="origin-top" />
              {unread ? (
                <span
                  ref={badge}
                  className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-3xs leading-none font-semibold text-primary-foreground tabular-nums ring-2 ring-background"
                >
                  {unread > 99 ? "99+" : unread}
                </span>
              ) : null}
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Notifications</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" sideOffset={8} className="w-[min(calc(100vw-1.5rem),380px)] overflow-hidden p-0">
        {open ? <BellPanel unread={unread} onClose={() => setOpen(false)} /> : null}
      </PopoverContent>
    </Popover>
  );
}

function BellPanel({ unread, onClose }: { unread: number; onClose: () => void }) {
  const q = useNotifications(false);
  const mark = useMarkRead();
  const sheet = useItemSheet();
  const router = useRouter();
  const status = useLiveStatus();
  const list = useMemo(() => (q.data?.pages[0]?.notifications ?? []).slice(0, 8), [q.data]);

  const openN = (n: Notification) => {
    if (!n.read_at) mark.mutate({ ids: [n.id] });
    onClose();
    if (n.entity_type === "work_item" && n.project_key && n.item_number) sheet.open(n.project_key, n.item_number);
    else if (n.entity_type === "doc" && n.doc_space_id) router.push(`/docs/${n.doc_space_id}/${n.entity_id}`);
    else if (n.entity_type === "email") router.push("/settings/email");
    else if (n.entity_type === "automation_rule" && n.project_key) router.push(`/p/${n.project_key}/automations/${n.entity_id}`);
    else toast.info("This item is no longer available");
  };

  return (
    <div className="flex max-h-[min(70vh,520px)] flex-col">
      <div className="flex items-center gap-2 border-b px-3 py-2.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-sm font-semibold">
            Notifications
            <span
              className={cn("size-1.5 rounded-full", status === "live" ? "bg-(--tone-green)" : status === "polling" ? "bg-(--tone-yellow)" : "bg-muted-foreground/40")}
              title={status === "live" ? "Live" : status === "polling" ? "Checking every 30 seconds" : "Connecting"}
            />
          </div>
          <div className="text-xs text-muted-foreground">{unread ? `${unread} unread` : "You're all caught up"}</div>
        </div>
        <PendingButton variant="ghost" size="xs" disabled={!unread} pending={mark.isPending && !!mark.variables?.all} onClick={() => mark.mutate({ all: true })}>
          <CheckCheck /> Mark all read
        </PendingButton>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-xs" asChild>
              <Link href="/settings/notifications" onClick={onClose} aria-label="Notification settings">
                <Settings2 />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Notification settings</TooltipContent>
        </Tooltip>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {q.isLoading ? (
          <div className="space-y-1 p-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-start gap-3 px-1.5 py-2">
                <Skeleton className="size-7 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
            <span className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <Bell className="size-4.5" />
            </span>
            <div className="text-sm font-medium">No notifications yet</div>
            <p className="text-xs text-muted-foreground">When someone assigns you, mentions you or comments on a ticket you watch, it shows up here.</p>
          </div>
        ) : (
          <ul className="p-1">
            {list.map((n) => (
              <li key={n.id}>
                <button
                  type="button"
                  onClick={() => openN(n)}
                  className={cn(
                    "group flex w-full items-start gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-accent focus-visible:bg-accent focus-visible:outline-none",
                    !n.read_at && "bg-primary/[0.04]",
                  )}
                >
                  <span className="relative mt-0.5 shrink-0">
                    {fromFlow(n) ? <FlowAvatar size="sm" /> : <ActorAvatar actor={n.actor_id ? { user_id: n.actor_id, display_name: n.actor_name, avatar_path: n.actor_avatar_path } : null} size="sm" />}
                    <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full border bg-background text-muted-foreground">
                      {notificationIcon(n.kind)}
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-ui leading-snug text-muted-foreground">
                      <span className="font-medium text-foreground">{noticeActor(n)}</span> {notificationText(n.kind, n.changes)}
                    </span>
                    <span className={cn("mt-0.5 block truncate text-ui leading-snug", n.read_at ? "text-muted-foreground" : "font-medium text-foreground")}>
                      {n.project_key && n.item_number ? <span className="mr-1 font-mono text-2xs text-muted-foreground">{`${n.project_key}-${n.item_number}`}</span> : null}
                      {n.item_title ?? n.title}
                    </span>
                    {n.kind === "automation_message" && n.item_title ? (
                      <span className="mt-0.5 line-clamp-2 block text-xs leading-snug text-muted-foreground" data-testid="flow-message">“{n.title}”</span>
                    ) : null}
                    <span className="mt-0.5 block text-2xs text-muted-foreground">{relativeTime(n.created_at)}</span>
                  </span>
                  {!n.read_at ? <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="border-t p-1">
        <Button variant="ghost" size="sm" className="w-full justify-center text-muted-foreground" onClick={() => { onClose(); inboxPanel.open(); }}>
          <Inbox /> See all
        </Button>
      </div>
    </div>
  );
}
