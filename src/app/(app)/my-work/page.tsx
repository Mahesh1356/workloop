"use client";

import { useMemo } from "react";
import Link from "@/components/app/link";
import { AlarmClock, ArrowRight, CalendarDays, CalendarRange, CheckCircle2, Inbox as InboxIcon, Infinity as InfinityIcon, Sun, Target } from "lucide-react";
import { Chip, CountBadge, ItemKey } from "@/components/common/chips";
import { StatCard } from "@/components/common/stat-card";
import { PageIcon, PageHeader } from "@/components/common/page";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { PriorityIcon, ProjectIcon, StatusIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { useMyWork, useNotifications } from "@/components/items/hooks";
import { useItemSheet } from "@/components/items/item-sheet";
import { useMe } from "@/lib/client/hooks";
import { addDays, formatPlainDate, relativeTime, todayUtc } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import type { ItemRow } from "@/components/items/types";
import { noticeActor, notificationText } from "@/components/items/notifications";

type Bucket = "overdue" | "today" | "week" | "later" | "none";
const BUCKETS: { id: Bucket; label: string; icon: typeof Sun; tone: string }[] = [
  { id: "overdue", label: "Overdue", icon: AlarmClock, tone: "text-destructive" },
  { id: "today", label: "Due today", icon: Sun, tone: "text-amber-700 dark:text-amber-400" },
  { id: "week", label: "This week", icon: CalendarDays, tone: "text-primary" },
  { id: "later", label: "Later", icon: CalendarRange, tone: "text-muted-foreground" },
  { id: "none", label: "No due date", icon: InfinityIcon, tone: "text-muted-foreground" },
];

function bucketOf(due: string | null, today: string, weekEnd: string): Bucket {
  if (!due) return "none";
  if (due < today) return "overdue";
  if (due === today) return "today";
  if (due <= weekEnd) return "week";
  return "later";
}

export default function MyWorkPage() {
  useCrumbs([{ label: "My work" }]);
  const { data: me } = useMe();
  const { data, isLoading } = useMyWork();
  const sheet = useItemSheet();
  const today = todayUtc();
  const weekEnd = addDays(today, 7);

  const groups = useMemo(() => {
    const m = new Map<Bucket, ItemRow[]>(BUCKETS.map((b) => [b.id, []]));
    for (const it of data?.items ?? []) m.get(bucketOf(it.due_date, today, weekEnd))!.push(it);
    return m;
  }, [data, today, weekEnd]);

  const first = me?.user.display_name.split(" ")[0];
  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PageHeader
        icon={<PageIcon icon={Target} />}
        title={first ? `${greeting}, ${first}` : "My work"}
        description="Open tickets assigned to you, across every project"
      />
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 py-5 md:px-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-5">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BUCKETS.slice(0, 4).map((b) => (
                <StatCard
                  key={b.id}
                  label={b.label}
                  icon={b.icon}
                  iconClassName={b.tone}
                  loading={isLoading}
                  value={groups.get(b.id)!.length}
                  alert={b.id === "overdue" && groups.get(b.id)!.length > 0}
                />
              ))}
            </div>

            {isLoading ? (
              <div className="space-y-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-11 w-full" />
                ))}
              </div>
            ) : !data?.items.length ? (
              <Empty className="rounded-xl border py-16">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <CheckCircle2 />
                  </EmptyMedia>
                  <EmptyTitle>Nothing on your plate</EmptyTitle>
                  <EmptyDescription>Tickets assigned to you show up here, sorted by when they&apos;re due.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              BUCKETS.map((b) => {
                const list = groups.get(b.id)!;
                if (!list.length) return null;
                return (
                  <section key={b.id}>
                    <h2 className={cn("mb-2 flex items-center gap-2 text-[13px] font-medium", b.tone)}>
                      <b.icon className="size-4" />
                      {b.label}
                      <span className="text-xs font-normal text-muted-foreground tabular-nums">{list.length}</span>
                    </h2>
                    <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
                      {list.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => sheet.open(it.project_key, it.number)}
                          className="flex w-full items-center gap-2.5 border-t px-3 py-2.5 text-left text-[13px] transition-colors first:border-t-0 hover:bg-accent/50 sm:gap-3"
                        >
                          <StatusIcon category={it.status_category} />
                          <ProjectIcon project={{ key: it.project_key, color: it.project_color, icon: it.project_icon }} className="hidden size-4 text-[8px] sm:inline-flex" />
                          <ItemKey className="sm:w-16">{it.key}</ItemKey>
                          <span className="min-w-0 flex-1 truncate font-medium">{it.title}</span>
                          {it.is_blocked ? <Chip tone="danger" className="hidden sm:inline-flex">Blocked</Chip> : null}
                          <span className="hidden max-w-32 truncate text-xs text-muted-foreground md:inline">{it.project_name}</span>
                          <PriorityIcon priority={it.priority} className="size-3.5" />
                          {it.due_date ? (
                            <span className={cn("shrink-0 text-right text-xs tabular-nums sm:w-14", b.id === "overdue" ? "text-destructive" : "text-muted-foreground")}>
                              {formatPlainDate(it.due_date)}
                            </span>
                          ) : (
                            <span className="hidden w-14 shrink-0 sm:block" />
                          )}
                        </button>
                      ))}
                    </div>
                  </section>
                );
              })
            )}
          </div>
          <RecentNotifications />
        </div>
      </div>
    </div>
  );
}

function RecentNotifications() {
  const { data, isLoading } = useNotifications();
  const sheet = useItemSheet();
  const list = (data?.pages[0]?.notifications ?? []).slice(0, 8);
  const unread = data?.pages[0]?.unread ?? 0;
  return (
    <aside className="min-w-0">
      <div className="rounded-xl border bg-card shadow-xs lg:sticky lg:top-4">
        <div className="flex items-center gap-2 border-b px-3 py-2.5">
          <InboxIcon className="size-4 text-muted-foreground" />
          <span className="text-sm font-medium">Notifications</span>
          {unread ? <CountBadge className="bg-primary/10 text-primary">{unread}</CountBadge> : null}
          <Button asChild variant="ghost" size="xs" className="ml-auto text-muted-foreground">
            <Link href="/inbox">
              Inbox <ArrowRight />
            </Link>
          </Button>
        </div>
        {isLoading ? (
          <div className="space-y-2 p-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : list.length ? (
          <div>
            {list.map((n) => (
              <button
                key={n.id}
                type="button"
                disabled={!n.project_key || !n.item_number}
                onClick={() => n.project_key && n.item_number && sheet.open(n.project_key, n.item_number)}
                className="flex w-full items-start gap-2.5 border-t px-3 py-2.5 text-left first:border-t-0 hover:bg-accent/50"
              >
                <UserAvatar user={n.actor_id ? { user_id: n.actor_id, display_name: n.actor_name, avatar_path: n.actor_avatar_path } : null} size="xs" className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[13px] leading-snug">
                    <span className="font-medium">{noticeActor(n)}</span> {notificationText(n.kind, n.changes)}{" "}
                    <span className="text-muted-foreground">{n.project_key && n.item_number ? `${n.project_key}-${n.item_number}` : n.title}</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground">{relativeTime(n.created_at)}</span>
                </span>
                {!n.read_at ? <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="Unread" /> : null}
              </button>
            ))}
          </div>
        ) : (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">No notifications yet.</p>
        )}
      </div>
    </aside>
  );
}

