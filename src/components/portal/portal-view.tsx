"use client";

import Link from "next/link";
import { ArrowLeft, CalendarClock, CheckCircle2, CircleDashed, Flag, Loader, Rocket, Sparkles } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { DynamicIcon } from "@/components/common/item-meta";
import { ProjectBadge } from "@/components/projects/pickers";
import { formatPlainDate, relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { usePortal, usePortalList } from "./hooks";
import type { PortalData, PortalTicket } from "./types";

const pct = (done: number, total: number) => (total ? Math.round((done / total) * 100) : 0);

function Bar({ value, className, tone = "primary" }: { value: number; className?: string; tone?: "primary" | "done" | "late" }) {
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)} role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
      <div
        className={cn("h-full rounded-full transition-[width]", tone === "done" ? "bg-emerald-500" : tone === "late" ? "bg-amber-500" : "bg-primary")}
        style={{ width: `${Math.max(value, value > 0 ? 2 : 0)}%` }}
      />
    </div>
  );
}

function Card({ title, icon, children, className, aside }: { title: string; icon: React.ReactNode; children: React.ReactNode; className?: string; aside?: React.ReactNode }) {
  return (
    <section className={cn("rounded-xl border bg-card p-4 shadow-xs md:p-5", className)}>
      <div className="mb-3 flex items-center gap-2">
        <span className="text-muted-foreground [&_svg]:size-4">{icon}</span>
        <h2 className="text-sm font-semibold">{title}</h2>
        {aside ? <div className="ml-auto text-xs text-muted-foreground">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

function TicketLine({ t, right }: { t: PortalTicket; right?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5 py-2 text-[13px]">
      <DynamicIcon name={t.type_icon ?? "square-check"} color={t.type_color} className="size-4 shrink-0" />
      <span className="min-w-0 flex-1 truncate">{t.title}</span>
      <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{t.type}</span>
      {right}
    </li>
  );
}

/** The client's read-only page for one project. */
export function PortalView({ projectKey }: { projectKey: string }) {
  const q = usePortal(projectKey);
  const list = usePortalList();
  if (q.isPending) return <PortalSkeleton />;
  if (q.error || !q.data) {
    return (
      <Empty className="border bg-card">
        <EmptyHeader>
          <EmptyMedia variant="icon"><CircleDashed /></EmptyMedia>
          <EmptyTitle>This portal isn&apos;t available</EmptyTitle>
          <EmptyDescription>It may have been turned off, or you don&apos;t have access to it. Ask your contact to check.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent><Button asChild variant="outline"><Link href="/portal">Your projects</Link></Button></EmptyContent>
      </Empty>
    );
  }
  return <Loaded d={q.data} showBack={(list.data?.projects.length ?? 0) > 1} />;
}

function Loaded({ d, showBack }: { d: PortalData; showBack: boolean }) {
  const overall = pct(d.progress.done, d.progress.total);
  const open = d.milestones.filter((m) => m.state === "open");
  const nextMs = open.find((m) => m.target_date);
  return (
    <div className="space-y-5">
      {showBack ? (
        <Link href="/portal" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" /> All projects</Link>
      ) : null}
      <section className="relative overflow-hidden rounded-2xl border bg-card p-5 shadow-xs md:p-7">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-72 rounded-full bg-primary/10 blur-3xl" />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
          <div className="flex items-center gap-3.5">
            <ProjectBadge icon={d.project.icon} color={d.project.color} label={d.project.key} size="xl" />
            <div className="min-w-0">
              <h1 className="truncate text-xl font-semibold tracking-tight md:text-2xl">{d.project.name}</h1>
              <p className="text-sm text-muted-foreground">
                Progress overview{d.progress.updated_at ? <> · updated {relativeTime(d.progress.updated_at)}</> : null}
              </p>
            </div>
          </div>
          {nextMs ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 self-start rounded-lg border bg-background/60 px-3 py-2 text-[13px] md:self-auto">
              <CalendarClock className="size-4 text-muted-foreground" />
              <span className="whitespace-nowrap text-muted-foreground">Next milestone</span>
              <span className="font-medium">{nextMs.name}</span>
              <span className="whitespace-nowrap text-muted-foreground">· {formatPlainDate(nextMs.target_date, { month: "short", day: "numeric", year: "numeric" })}</span>
            </div>
          ) : null}
        </div>
        <div className="relative mt-6">
          <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="text-3xl font-semibold tracking-tight tabular-nums">{overall}%</span>
              <span className="ml-2 text-sm text-muted-foreground">complete</span>
            </div>
            <div className="flex flex-wrap justify-end gap-x-4 gap-y-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              <span><b className="font-semibold text-foreground">{d.progress.done}</b> done</span>
              <span><b className="font-semibold text-foreground">{d.progress.in_progress}</b> in progress</span>
              <span><b className="font-semibold text-foreground">{Math.max(d.progress.total - d.progress.done - d.progress.in_progress, 0)}</b> to do</span>
            </div>
          </div>
          <Bar value={overall} className="h-2.5" />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-5">
        <Card title="Milestones" icon={<Flag />} className="lg:col-span-3" aside={d.milestones.length ? `${d.milestones.filter((m) => m.state === "done").length} of ${d.milestones.length} reached` : undefined}>
          {d.milestones.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">No milestones yet.</p>
          ) : (
            <ul className="space-y-4">
              {d.milestones.map((m) => {
                const p = m.state === "done" ? 100 : pct(m.done, m.total);
                return (
                  <li key={`${m.name}-${m.target_date}`}>
                    <div className="mb-1.5 flex items-center gap-2 text-[13px]">
                      {m.state === "done" ? <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> : <Flag className="size-4 shrink-0 text-muted-foreground" />}
                      <span className="min-w-0 flex-1 truncate font-medium">{m.name}</span>
                      <span className={cn("shrink-0 text-xs tabular-nums", m.overdue ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
                        {m.state === "done" ? "Reached" : m.target_date ? `${m.overdue ? "Was due" : "Target"} ${formatPlainDate(m.target_date)}` : "No date yet"}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <Bar value={p} tone={m.state === "done" ? "done" : m.overdue ? "late" : "primary"} />
                      <span className="shrink-0 text-right text-xs whitespace-nowrap text-muted-foreground tabular-nums">{m.done}/{m.total} · {p}%</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card
          title="Coming next"
          icon={<Sparkles />}
          className="lg:col-span-2"
          aside={d.sprint ? `${d.sprint.name}${d.sprint.ends_on ? ` · ends ${formatPlainDate(d.sprint.ends_on)}` : ""}` : undefined}
        >
          {d.next.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">Nothing planned right now.</p>
          ) : (
            <ul className="-my-2 divide-y">
              {d.next.map((t, i) => (
                <TicketLine
                  key={`${t.title}-${i}`}
                  t={t}
                  right={t.started ? <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400"><Loader className="size-3" /> In progress</span> : null}
                />
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Recently shipped" icon={<Rocket />} aside="Last 30 days">
        {d.shipped.length === 0 ? (
          <p className="text-[13px] text-muted-foreground">Nothing shipped in the last 30 days.</p>
        ) : (
          <ul className="-my-2 divide-y">
            {d.shipped.map((t, i) => (
              <TicketLine key={`${t.title}-${i}`} t={t} right={<span className="shrink-0 text-xs text-muted-foreground tabular-nums">{formatPlainDate(t.completed_on)}</span>} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function PortalSkeleton() {
  return (
    <div className="space-y-5">
      <Skeleton className="h-48 w-full rounded-2xl" />
      <div className="grid gap-5 lg:grid-cols-5">
        <Skeleton className="h-64 rounded-xl lg:col-span-3" />
        <Skeleton className="h-64 rounded-xl lg:col-span-2" />
      </div>
    </div>
  );
}
