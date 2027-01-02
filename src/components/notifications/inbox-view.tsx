"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BellRing, CheckCheck, Inbox as InboxIcon, Mail, MailOpen } from "lucide-react";
import { toast } from "sonner";
import { PendingButton } from "@/components/common/pending-button";
import { PageIcon, PageHeader } from "@/components/common/page";
import { ActorAvatar, FlowAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { InboxRowsSkeleton } from "@/components/app/skeletons";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useMarkRead, useNotifications } from "@/components/items/hooks";
import { useItemSheet } from "@/components/items/item-sheet";
import { dayLabel, notificationIcon, noticeActor, fromFlow, notificationText } from "@/components/items/notifications";
import type { Notification } from "@/components/items/types";
import { formatMoment, relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";

/**
 * Your notifications: day groups, All/Unread, mark read. The Inbox page and the
 * side panel the bell's "See all" opens both show this.
 */
export function InboxView({ inPanel = false, onNavigate }: { inPanel?: boolean; onNavigate?: () => void }) {
  const [unreadOnly, setUnreadOnly] = useState(false);
  const q = useNotifications(unreadOnly);
  const mark = useMarkRead();
  const sheet = useItemSheet();
  const router = useRouter();
  const all = useMemo(() => q.data?.pages.flatMap((p) => p.notifications) ?? [], [q.data]);
  const unread = q.data?.pages[0]?.unread ?? 0;

  const groups = useMemo(() => {
    const out: { label: string; items: Notification[] }[] = [];
    for (const n of all) {
      const l = dayLabel(n.created_at);
      const last = out[out.length - 1];
      if (last && last.label === l) last.items.push(n);
      else out.push({ label: l, items: [n] });
    }
    return out;
  }, [all]);

  const openN = (n: Notification) => {
    if (!n.read_at) mark.mutate({ ids: [n.id] });
    onNavigate?.();
    if (n.entity_type === "work_item" && n.project_key && n.item_number) sheet.open(n.project_key, n.item_number);
    else if (n.entity_type === "doc" && n.doc_space_id) router.push(`/docs/${n.doc_space_id}/${n.entity_id}`);
    else if (n.entity_type === "email") router.push("/settings/email");
    else if (n.entity_type === "automation_rule" && n.project_key) router.push(`/p/${n.project_key}/automations/${n.entity_id}`);
    else toast.info("This item is no longer available");
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {inPanel ? (
        <div className="flex shrink-0 flex-col gap-3 border-b px-4 pt-4 pb-3">
          <div className="pr-8">
            <h2 className="text-base font-semibold">Notifications</h2>
            <p className="text-xs text-muted-foreground">{unread ? `${unread} unread notification${unread === 1 ? "" : "s"}` : "You're all caught up"}</p>
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="flex rounded-md border p-0.5 text-sm">
              {[
                { v: false, l: "All" },
                { v: true, l: "Unread" },
              ].map((t) => (
                <button
                  key={t.l}
                  type="button"
                  onClick={() => setUnreadOnly(t.v)}
                  className={cn("rounded px-2.5 py-1 transition-colors", unreadOnly === t.v ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground")}
                >
                  {t.l}
                </button>
              ))}
            </div>
            <PendingButton variant="outline" size="sm" disabled={!unread} pending={mark.isPending && !!mark.variables?.all} onClick={() => mark.mutate({ all: true }, { onSuccess: () => toast.success("All caught up") })}>
              <CheckCheck /> Mark all read
            </PendingButton>
          </div>
        </div>
      ) : (
        <PageHeader
          icon={<PageIcon icon={InboxIcon} />}
          title="Inbox"
          description={unread ? `${unread} unread notification${unread === 1 ? "" : "s"}` : "You're all caught up"}
          actions={
          <>
            <div className="flex rounded-md border p-0.5 text-sm">
              {[
                { v: false, l: "All" },
                { v: true, l: "Unread" },
              ].map((t) => (
                <button
                  key={t.l}
                  type="button"
                  onClick={() => setUnreadOnly(t.v)}
                  className={cn("rounded px-2.5 py-1 transition-colors", unreadOnly === t.v ? "bg-accent font-medium" : "text-muted-foreground hover:text-foreground")}
                >
                  {t.l}
                </button>
              ))}
            </div>
            <PendingButton variant="outline" size="sm" disabled={!unread} pending={mark.isPending && !!mark.variables?.all} onClick={() => mark.mutate({ all: true }, { onSuccess: () => toast.success("All caught up") })}>
              <CheckCheck /> Mark all read
            </PendingButton>
          </>
          }
        />
      )}
      <div className="flex-1 overflow-y-auto">
        <div className={inPanel ? "px-4 py-4" : "px-4 py-4 md:px-6 md:py-6"}>
          {q.isLoading ? (
            <InboxRowsSkeleton />
          ) : !all.length ? (
            <Empty className={cn("rounded-xl border", inPanel ? "py-10" : "py-16")}>
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <BellRing />
                </EmptyMedia>
                <EmptyTitle>{unreadOnly ? "No unread notifications" : "Nothing here yet"}</EmptyTitle>
                <EmptyDescription>You&apos;ll hear about tickets assigned to you, mentions, and changes to tickets you watch.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <div className={inPanel ? "space-y-5" : "space-y-6"}>
              {groups.map((g) => (
                <section key={g.label}>
                  <h2 className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">{g.label}</h2>
                  <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
                    {g.items.map((n) => (
                      <div
                        key={n.id}
                        role="button"
                        tabIndex={0}
                        onClick={() => openN(n)}
                        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), openN(n))}
                        className={cn(
                          "group relative flex cursor-pointer items-start gap-3 border-t px-3 py-3 outline-none first:border-t-0 hover:bg-accent/40 focus-visible:bg-accent/50 sm:px-4",
                          !n.read_at && "bg-primary/[0.03]",
                        )}
                      >
                        <span className="relative mt-0.5">
                          {fromFlow(n) ? <FlowAvatar size="md" /> : <ActorAvatar actor={n.actor_id ? { user_id: n.actor_id, display_name: n.actor_name, avatar_path: n.actor_avatar_path } : null} size="md" />}
                          <span className="absolute -right-1 -bottom-1 flex size-4 items-center justify-center rounded-full border-2 border-card bg-muted text-muted-foreground">
                            {notificationIcon(n.kind)}
                          </span>
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm leading-snug">
                            <span className="font-medium">{noticeActor(n)}</span> <span className="text-muted-foreground">{notificationText(n.kind, n.changes)}</span>{" "}
                            {n.project_key && n.item_number ? <span className="font-medium tabular-nums">{`${n.project_key}-${n.item_number}`}</span> : null}
                          </p>
                          <p className="truncate text-sm text-muted-foreground">{n.item_title ?? n.title}</p>
                          {n.kind === "automation_message" && n.item_title ? <p className="line-clamp-2 text-xs text-muted-foreground" data-testid="flow-message">“{n.title}”</p> : null}
                          <time className="text-xs text-muted-foreground" dateTime={n.created_at} title={formatMoment(n.created_at)}>
                            {relativeTime(n.created_at)}
                          </time>
                        </div>
                        <div className="flex items-center gap-1">
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <PendingButton
                                variant="ghost"
                                size="icon-xs"
                                pending={mark.isPending && !!mark.variables?.ids?.includes(n.id) && !mark.variables?.all}
                                className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 max-sm:opacity-60 data-[pending]:opacity-100"
                                aria-label={n.read_at ? "Mark as unread" : "Mark as read"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  mark.mutate(n.read_at ? { ids: [n.id], unread: true } : { ids: [n.id] });
                                }}
                              >
                                {n.read_at ? <Mail /> : <MailOpen />}
                              </PendingButton>
                            </TooltipTrigger>
                            <TooltipContent>{n.read_at ? "Mark as unread" : "Mark as read"}</TooltipContent>
                          </Tooltip>
                          {!n.read_at ? <span className="size-2 rounded-full bg-primary" aria-label="Unread" /> : <span className="size-2" />}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}
              {q.hasNextPage ? (
                <div className="flex justify-center">
                  <Button variant="outline" size="sm" onClick={() => q.fetchNextPage()} disabled={q.isFetchingNextPage}>
                    {q.isFetchingNextPage ? "Loading…" : "Load older"}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
