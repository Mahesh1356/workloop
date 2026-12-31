"use client";

import Link from "@/components/app/link";
import { useRouter } from "next/navigation";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { ClipboardList, ExternalLink, Globe, Plus, RotateCcw, Ticket, Trash2, Users, FolderKanban } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { groupByShortcuts, hueColor, useShortcuts } from "@/components/app/shell/shortcuts";
import { StarButton } from "@/components/common/star-button";
import { ViewToggle, useViewPref } from "@/components/common/view-toggle";
import { CollapsibleSection } from "@/components/common/collapsible-section";
import { ListGroup, RecentIcon, StarredIcon } from "@/components/common/list-group";
import type { CSSProperties } from "react";
import { PageBody, PageHeader, PageIcon } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { CardGridSkeleton } from "@/components/app/skeletons";
import { PendingButton } from "@/components/common/pending-button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { can } from "@/components/settings/roles-hooks";
import { errorText } from "@/lib/client/action-toast";
import { useMe, useProjects } from "@/lib/client/hooks";
import { TRASH_DAYS, purgeDate } from "@/lib/shared/trash";
import { cn } from "@/lib/utils";
import { useCreateForm, useForms, useRestoreForm } from "./hooks";
import type { FormSummaryRow } from "./types";

/** Which projects can fill a form, in a few words: the project's name, or "3 projects". */
function projectsLabel(f: Pick<FormSummaryRow, "access_project_id" | "access_project_ids">, projectName: (id: string | null) => string | undefined) {
  const ids = f.access_project_ids?.length ? f.access_project_ids : f.access_project_id ? [f.access_project_id] : [];
  return ids.length > 1 ? `${ids.length} projects` : projectName(ids[0] ?? null);
}

export function AccessBadge({ form, projectName }: { form: Pick<FormSummaryRow, "access">; projectName?: string }) {
  const Icon = form.access === "public" ? Globe : form.access === "project" ? FolderKanban : Users;
  const label = form.access === "public" ? "Public link" : form.access === "project" ? (projectName ?? "Chosen projects") : "Workspace";
  return (
    <span className="inline-flex max-w-40 items-center gap-1 truncate text-xs text-muted-foreground">
      <Icon className="size-3.5 shrink-0" /> <span className="truncate">{label}</span>
    </span>
  );
}

/** When a trashed form goes for good. */
function PurgeNote({ deletedAt }: { deletedAt: string }) {
  const date = purgeDate(deletedAt);
  return (
    <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
      <Trash2 className="size-3.5 shrink-0" /> {date > new Date() ? `Deleted for good on ${format(date, "MMM d, yyyy")}` : "Will be deleted for good soon"}
    </span>
  );
}

function FormCard({ f, projectName, starred }: { f: FormSummaryRow; projectName: (id: string | null) => string | undefined; starred: boolean }) {
  const restore = useRestoreForm();
  const hue = hueColor(f.id);
  const status = f.deleted_at ? null : !f.published_at ? (
    <span className="inline-flex h-5 items-center gap-1.5 rounded-full border border-dashed bg-muted px-2 text-2xs font-medium text-muted-foreground"><span className="size-1.5 rounded-full border border-current" /> Draft</span>
  ) : f.accepting ? (
    <span className="tint inline-flex h-5 items-center gap-1.5 rounded-full border px-2 text-2xs font-medium [--tint:var(--tone-green)]"><span className="size-1.5 rounded-full bg-current" /> Open</span>
  ) : (
    <span className="inline-flex h-5 items-center gap-1.5 rounded-full border bg-muted px-2 text-2xs font-medium text-muted-foreground"><span className="size-1.5 rounded-full bg-current opacity-60" /> Closed</span>
  );
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="tint flex size-10 items-center justify-center rounded-lg border [&_svg]:size-5" style={{ "--tint": hue } as CSSProperties} aria-hidden>
          <ClipboardList />
        </span>
        <div className="flex items-center gap-1">
          {status}
          {!f.deleted_at ? <StarButton kind="form" id={f.id} name={f.title} starred={starred} className="-my-1 -mr-1" /> : null}
        </div>
      </div>
      <div className="min-w-0">
        <h3 className="truncate text-sm font-semibold">{f.title}</h3>
        <p className="mt-1 line-clamp-2 min-h-10 text-ui leading-5 text-muted-foreground">{f.description || "No description"}</p>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <AccessBadge form={f} projectName={projectsLabel(f, projectName)} />
        {f.ticket_enabled ? <span className="inline-flex items-center gap-1 text-xs text-info"><Ticket className="size-3.5" /> Makes tickets</span> : null}
      </div>
      <div className="mt-auto flex items-end justify-between gap-2 border-t pt-3">
        <div>
          <div className="text-xl leading-none font-semibold tabular-nums">{f.response_count}</div>
          <div className="mt-1 text-2xs text-muted-foreground">{f.response_count === 1 ? "response" : "responses"}</div>
        </div>
        <span className="truncate text-2xs text-muted-foreground">{f.last_response_at ? `Last ${formatDistanceToNow(new Date(f.last_response_at), { addSuffix: true })}` : "None yet"}</span>
      </div>
    </>
  );
  const cls = cn(
    "group relative flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-xs transition-all focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
    f.deleted_at ? "border-dashed bg-muted/40" : "hover:-translate-y-px hover:border-foreground/15 hover:shadow-md",
  );
  if (f.deleted_at) {
    return (
      <div className={cls}>
        {body}
        <PurgeNote deletedAt={f.deleted_at} />
        <PendingButton
          variant="outline"
          size="sm"
          className="relative"
          pending={restore.isPending}
          onClick={() => restore.mutate(f.id, { onSuccess: () => toast.success(`${f.title} restored`), onError: (e) => toast.error(errorText(e, "Couldn't restore the form")) })}
        >
          <RotateCcw /> Restore form
        </PendingButton>
      </div>
    );
  }
  return <Link href={`/forms/${f.id}`} className={cls} data-testid="form-card">{body}</Link>;
}

/** One form as a row in the list view: icon, title, status, who can fill it, responses and the latest one. */
function FormRow({ f, projectName, starred }: { f: FormSummaryRow; projectName: (id: string | null) => string | undefined; starred: boolean }) {
  const restore = useRestoreForm();
  const body = (
    <>
      <span className="tint flex size-8 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-4.5" style={{ "--tint": hueColor(f.id) } as CSSProperties} aria-hidden>
        <ClipboardList />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold">{f.title}</span>
        </div>
        <div className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
          {f.deleted_at ? <PurgeNote deletedAt={f.deleted_at} /> : !f.published_at ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-1.5 rounded-full border border-current" /> Draft · not published</span>
          ) : f.accepting ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-success"><span className="size-1.5 rounded-full bg-success" /> Accepting responses</span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"><span className="size-1.5 rounded-full bg-muted-foreground/50" /> Closed</span>
          )}
          <AccessBadge form={f} projectName={projectsLabel(f, projectName)} />
          {f.ticket_enabled ? <span className="inline-flex items-center gap-1 text-xs text-info"><Ticket className="size-3.5" /> Makes tickets</span> : null}
        </div>
      </div>
      <span className="hidden w-24 shrink-0 text-right text-ui tabular-nums sm:block">{f.response_count} <span className="text-xs text-muted-foreground">{f.response_count === 1 ? "response" : "responses"}</span></span>
      <span className="hidden w-32 shrink-0 truncate text-right text-xs text-muted-foreground lg:block">
        {f.last_response_at ? `Last ${formatDistanceToNow(new Date(f.last_response_at), { addSuffix: true })}` : "No responses yet"}
      </span>
      {!f.deleted_at ? (
        <span className="flex w-8 shrink-0 justify-end">
          <StarButton kind="form" id={f.id} name={f.title} starred={starred} />
        </span>
      ) : null}
    </>
  );
  const cls = "group flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/40 focus-visible:bg-accent/40 focus-visible:outline-none";
  if (f.deleted_at) {
    return (
      <li className={cn(cls, "bg-muted/40")}>
        {body}
        <PendingButton
          variant="outline"
          size="sm"
          pending={restore.isPending}
          onClick={() => restore.mutate(f.id, { onSuccess: () => toast.success(`${f.title} restored`), onError: (e) => toast.error(errorText(e, "Couldn't restore the form")) })}
        >
          <RotateCcw /> Restore
        </PendingButton>
      </li>
    );
  }
  return <li><Link href={`/forms/${f.id}`} className={cls} data-testid="form-card">{body}</Link></li>;
}

/** /forms: forms you made (or all, for admins), forms shared with you to fill, and the trash. */
export function FormsOverview() {
  useCrumbs([{ label: "Forms" }]);
  const router = useRouter();
  const { data: me } = useMe();
  const { data, isPending } = useForms();
  const { data: projects } = useProjects();
  const create = useCreateForm();
  const canCreate = can(me, "forms.create");
  const projectName = (id: string | null) => (id ? projects?.find((p) => p.id === id)?.name : undefined);
  const active = (data?.managed ?? []).filter((f) => !f.deleted_at);
  const trashed = (data?.managed ?? []).filter((f) => f.deleted_at);
  const shared = data?.shared ?? [];
  const { data: shortcuts } = useShortcuts();
  const g = groupByShortcuts(active, "form", (f) => f.id, shortcuts, 3);
  const grouped = g.starred.length > 0 || g.recent.length > 0;
  const [view, setView] = useViewPref("forms");
  const grid = (list: FormSummaryRow[], withNew = false) => view === "list" ? (
    <ul className="divide-y overflow-hidden rounded-xl border bg-card">
      {list.map((f) => <FormRow key={f.id} f={f} projectName={projectName} starred={g.isStarred(f.id)} />)}
    </ul>
  ) : (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {list.map((f) => <FormCard key={f.id} f={f} projectName={projectName} starred={g.isStarred(f.id)} />)}
      {withNew && canCreate ? (
        <button
          type="button"
          onClick={newForm}
          className="flex min-h-36 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-accent/40 hover:text-foreground"
        >
          <Plus className="size-5" /> New form
        </button>
      ) : null}
    </div>
  );
  const newForm = () =>
    create.mutate(undefined, {
      onSuccess: (f) => router.push(`/forms/${f.id}`),
      onError: (e) => toast.error(errorText(e, "Couldn't create a form")),
    });

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title="Forms"
        description="Collect requests from your team or anyone with a link, and turn answers into tickets."
        icon={<PageIcon icon={ClipboardList} />}
        actions={
          <>
            {active.length ? <ViewToggle value={view} onChange={setView} /> : null}
            {canCreate ? <PendingButton size="sm" pending={create.isPending} onClick={newForm}><Plus /> New form</PendingButton> : null}
          </>
        }
      />
      <PageBody className="space-y-8">
        {isPending ? (
          <CardGridSkeleton count={3} />
        ) : active.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon"><ClipboardList /></EmptyMedia>
              <EmptyTitle>No forms yet</EmptyTitle>
              <EmptyDescription>
                {canCreate ? "Make a form for bug reports, design requests or anything else. Share it with your team or a public link, and each answer can become a ticket." : "Your role doesn't include making forms. Forms shared with you show below."}
              </EmptyDescription>
            </EmptyHeader>
            {canCreate ? (
              <EmptyContent>
                <PendingButton pending={create.isPending} onClick={newForm}><Plus /> Create a form</PendingButton>
              </EmptyContent>
            ) : null}
          </Empty>
        ) : (
          <>
            {grouped && g.starred.length ? <ListGroup title="Starred" count={g.starred.length} icon={<StarredIcon />}>{grid(g.starred)}</ListGroup> : null}
            {grouped && g.recent.length ? <ListGroup title="Recently opened" icon={<RecentIcon />}>{grid(g.recent)}</ListGroup> : null}
{grouped && !g.rest.length && view === "list" ? null : (
            <ListGroup title={grouped ? "All other forms" : "Your forms"} count={grouped ? g.rest.length : active.length} icon={grouped ? undefined : <ClipboardList />}>
              {grid(grouped ? g.rest : active, true)}
            </ListGroup>
            )}
          </>
        )}

        {shared.length ? (
          <section>
            <h2 className="mb-3 flex items-center gap-1.5 text-2xs font-semibold tracking-wider text-muted-foreground uppercase"><Users className="size-3.5" /> Shared with you to fill in</h2>
            <div className="divide-y overflow-hidden rounded-xl border bg-card">
              {shared.map((f) => (
                <div key={f.id} className="flex items-center gap-3 px-4 py-3 hover:bg-accent/40">
                  <span className="tint flex size-8 shrink-0 items-center justify-center rounded-lg border [&_svg]:size-4" style={{ "--tint": hueColor(f.id) } as CSSProperties} aria-hidden><ClipboardList /></span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{f.title}</div>
                    <AccessBadge form={f} projectName={projectsLabel(f, projectName)} />
                  </div>
                  <Button size="sm" variant="outline" asChild>
                    <a href={`/f/${f.slug}`} target="_blank" rel="noreferrer"><ExternalLink /> Fill</a>
                  </Button>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {trashed.length ? (
          <CollapsibleSection
            icon={<Trash2 />}
            title="Trash"
            count={trashed.length}
            hint={`Forms are deleted for good ${TRASH_DAYS} days after they were trashed, with their responses and files. Tickets made from them stay.`}
          >
            {grid(trashed)}
          </CollapsibleSection>
        ) : null}
      </PageBody>
    </div>
  );
}
