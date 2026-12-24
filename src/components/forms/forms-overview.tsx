"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { ClipboardList, ExternalLink, Globe, Inbox, Plus, RotateCcw, Ticket, Trash2, Users, FolderKanban } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { PageBody, PageHeader, PageIcon } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingButton } from "@/components/common/pending-button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { can } from "@/components/settings/roles-hooks";
import { errorText } from "@/lib/client/action-toast";
import { useMe, useProjects } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { useCreateForm, useForms, useRestoreForm } from "./hooks";
import type { FormSummaryRow } from "./types";

export function AccessBadge({ form, projectName }: { form: Pick<FormSummaryRow, "access">; projectName?: string }) {
  const Icon = form.access === "public" ? Globe : form.access === "project" ? FolderKanban : Users;
  const label = form.access === "public" ? "Public link" : form.access === "project" ? (projectName ?? "One project") : "Workspace";
  return (
    <span className="inline-flex max-w-40 items-center gap-1 truncate text-xs text-muted-foreground">
      <Icon className="size-3.5 shrink-0" /> <span className="truncate">{label}</span>
    </span>
  );
}

function FormCard({ f, projectName }: { f: FormSummaryRow; projectName: (id: string | null) => string | undefined }) {
  const restore = useRestoreForm();
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="flex size-9 items-center justify-center rounded-lg border bg-muted/50 text-muted-foreground"><ClipboardList className="size-4" /></span>
        <div className="flex items-center gap-1.5">
          {!f.accepting && !f.deleted_at ? <Badge variant="secondary">Closed</Badge> : null}
          {f.ticket_enabled ? <Badge variant="outline" className="gap-1"><Ticket className="size-3" /> Tickets</Badge> : null}
          {f.deleted_at ? <Badge variant="destructive" className="gap-1"><Trash2 className="size-3" /> Trash</Badge> : null}
        </div>
      </div>
      <div className="mt-3 mb-3 min-w-0">
        <div className="truncate font-medium">{f.title}</div>
        <p className="mt-0.5 line-clamp-2 min-h-10 text-sm text-muted-foreground">{f.description || "No description"}</p>
      </div>
      <div className="mt-auto flex items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1" title="Responses"><Inbox className="size-3.5" /> {f.response_count}</span>
        <AccessBadge form={f} projectName={projectName(f.access_project_id)} />
        <span className="ml-auto truncate">{f.last_response_at ? `Last response ${formatDistanceToNow(new Date(f.last_response_at), { addSuffix: true })}` : "No responses yet"}</span>
      </div>
    </>
  );
  const cls = cn("group flex flex-col rounded-xl border bg-card p-4 transition-all", f.deleted_at ? "opacity-70" : "hover:-translate-y-px hover:border-foreground/20 hover:shadow-sm");
  if (f.deleted_at) {
    return (
      <div className={cls}>
        {body}
        <PendingButton
          variant="outline"
          size="sm"
          className="mt-3"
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
        actions={canCreate ? <PendingButton size="sm" pending={create.isPending} onClick={newForm}><Plus /> New form</PendingButton> : null}
      />
      <PageBody className="space-y-10">
        <section>
          <h2 className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Your forms</h2>
          {isPending ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</div>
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
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {active.map((f) => <FormCard key={f.id} f={f} projectName={projectName} />)}
              {canCreate ? (
                <button
                  type="button"
                  onClick={newForm}
                  className="flex min-h-44 flex-col items-center justify-center gap-2 rounded-xl border border-dashed text-sm text-muted-foreground transition-colors hover:border-foreground/30 hover:bg-accent/40 hover:text-foreground"
                >
                  <Plus className="size-5" /> New form
                </button>
              ) : null}
            </div>
          )}
        </section>

        {shared.length ? (
          <section>
            <h2 className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Shared with you</h2>
            <div className="divide-y rounded-xl border bg-card">
              {shared.map((f) => (
                <div key={f.id} className="flex items-center gap-3 px-4 py-3">
                  <ClipboardList className="size-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{f.title}</div>
                    <AccessBadge form={f} projectName={projectName(f.access_project_id)} />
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
          <section>
            <h2 className="mb-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">Trash</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{trashed.map((f) => <FormCard key={f.id} f={f} projectName={projectName} />)}</div>
          </section>
        ) : null}
      </PageBody>
    </div>
  );
}
