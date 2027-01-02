"use client";

import Link from "@/components/app/link";
import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useIsMutating } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Eye, FileX, MoreHorizontal, PauseCircle, PlayCircle, Rocket, Trash2, Undo2 } from "lucide-react";
import { PendingButton } from "@/components/common/pending-button";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { PageHeader } from "@/components/common/page";
import { FormIcon } from "./form-icon";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { FormEditorSkeleton } from "@/components/app/skeletons";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { errorText, startActionToast } from "@/lib/client/action-toast";
import { formKeys, formLink, useDiscardFormDraft, useForm, usePublishForm, useSaveForm, useTrashForm } from "./hooks";
import { FormBuilder } from "./form-builder";
import { FormSharing } from "./form-sharing";
import { FormTickets } from "./form-tickets";
import { FormResponses } from "./form-responses";

const TABS = [
  { id: "questions", label: "Questions" },
  { id: "sharing", label: "Sharing" },
  { id: "tickets", label: "Tickets" },
  { id: "responses", label: "Responses" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function copyText(text: string, what: string) {
  navigator.clipboard?.writeText(text).then(
    () => toast.success(`${what} copied`),
    () => toast.error("Couldn't copy"),
  );
}

/** /forms/:id: questions, sharing, ticket settings and responses of one form. */
export function FormEditor({ id }: { id: string }) {
  const { data: form, isPending, error } = useForm(id);
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = (TABS.find((t) => t.id === sp.get("tab"))?.id ?? "questions") as TabId;
  // Switch in the browser (no server round trip); Next.js keeps useSearchParams in step.
  const setTab = (t: string) => window.history.replaceState(null, "", t === "questions" ? pathname : `${pathname}?tab=${t}`);
  const save = useSaveForm(id);
  const trash = useTrashForm();
  const publish = usePublishForm(id);
  const discard = useDiscardFormDraft(id);
  const saving = useIsMutating({ mutationKey: formKeys.save(id) }) > 0;
  const [builderDirty, setBuilderDirty] = useState(false);
  // Bumped after Discard changes, so the builder starts again from the published form.
  const [builderKey, setBuilderKey] = useState(0);
  useCrumbs([{ label: "Forms", href: "/forms" }, { label: form?.title ?? "Form" }]);

  if (error) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon"><FileX /></EmptyMedia>
            <EmptyTitle>Form not found</EmptyTitle>
            <EmptyDescription>It may have been deleted, or only its owner and admins can open it. <Link href="/forms" className="underline">Back to forms</Link></EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }
  if (isPending || !form) return <FormEditorSkeleton />;
  const toggleAccepting = () =>
    save.mutate(
      { version: form.version, accepting: !form.accepting },
      { onSuccess: (f) => toast.success(f.accepting ? "The form is taking responses again" : "The form is closed to new responses"), onError: (e) => toast.error(errorText(e, "Couldn't change the form")) },
    );

  const published = !!form.published_at;
  const changes = !!form.draft;
  // Publish waits for the last edit to be saved, so what goes live is what's on screen.
  const waiting = builderDirty || saving;
  const doPublish = () =>
    publish.mutate(form.version, {
      onSuccess: () => toast.success(published ? "Your changes are live" : "Form published", { description: published ? undefined : "Its link works now. Share it from the Sharing tab." }),
      onError: (e) => toast.error(errorText(e, "Couldn't publish the form")),
    });
  const doDiscard = () => {
    const t = startActionToast("Discarding your changes…");
    discard.mutate(form.version, {
      onSuccess: () => {
        setBuilderKey((k) => k + 1);
        t.dismiss();
        toast.success("Changes discarded", { description: "The questions are back to the published form." });
      },
      onError: (e) => t.error(e, "Couldn't discard the changes"),
    });
  };
  const previewing = !published || changes;

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <span className="truncate">{form.title}</span>
            {!published ? (
              <Badge variant="secondary" data-testid="form-state">Draft</Badge>
            ) : changes ? (
              <Badge variant="outline" className="tint [--tint:var(--tone-yellow)]" data-testid="form-state">Unpublished changes</Badge>
            ) : null}
            {published && !form.accepting ? <Badge variant="secondary">Closed</Badge> : null}
          </span>
        }
        description={`${form.response_count} ${form.response_count === 1 ? "response" : "responses"}${form.ticket_enabled ? " · every response becomes a ticket" : ""}`}
        icon={<FormIcon id={form.id} size="lg" />}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => copyText(formLink(form.slug), "Form link")}><Copy /> Copy link</Button>
            <Button variant="outline" size="sm" asChild>
              <a href={previewing ? `/f/${form.slug}?preview=1` : `/f/${form.slug}`} target="_blank" rel="noreferrer"><Eye /> {previewing ? "Preview" : "Open form"}</a>
            </Button>
            <PendingButton
              size="sm"
              pending={publish.isPending}
              disabled={(published && !changes) || waiting}
              onClick={doPublish}
              title={waiting ? "Saving your last change…" : published && !changes ? "Everything is live" : undefined}
            >
              <Rocket /> {published ? "Publish changes" : "Publish"}
            </PendingButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More actions"><MoreHorizontal /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                {published && changes ? (
                  <>
                    <DropdownMenuItem onSelect={doDiscard}><Undo2 /> Discard changes</DropdownMenuItem>
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                <DropdownMenuItem onSelect={toggleAccepting}>
                  {form.accepting ? <><PauseCircle /> Stop taking responses</> : <><PlayCircle /> Take responses again</>}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => {
                    const t = startActionToast("Moving the form to Trash…");
                    trash.mutate(form.id, {
                      onSuccess: () => {
                        t.dismiss();
                        toast.success(`${form.title} moved to Trash`, { description: "Its link stops working. Restore it from Forms within 30 days." });
                        router.push("/forms");
                      },
                      onError: (e) => t.error(e, "Couldn't move the form to Trash"),
                    });
                  }}
                >
                  <Trash2 /> Move to Trash
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
        stackUntil="lg"
      >
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="max-w-full overflow-x-auto">
            {TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id}>
                {t.label}
                {t.id === "responses" && form.response_count ? <span className="ml-1 rounded bg-muted px-1 text-xs tabular-nums">{form.response_count}</span> : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </PageHeader>
      <div className="flex-1 bg-muted/20 px-4 py-4 md:px-6 md:py-6">
        {tab === "questions" ? <FormBuilder key={builderKey} form={form} onDirtyChange={setBuilderDirty} /> : null}
        {tab === "sharing" ? <FormSharing form={form} /> : null}
        {tab === "tickets" ? <FormTickets form={form} /> : null}
        {tab === "responses" ? <FormResponses form={form} /> : null}
      </div>
    </div>
  );
}
