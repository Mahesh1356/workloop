"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ClipboardList, Copy, Eye, FileX, MoreHorizontal, PauseCircle, PlayCircle, Trash2 } from "lucide-react";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { PageHeader, PageIcon } from "@/components/common/page";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { errorText } from "@/lib/client/action-toast";
import { formLink, useForm, useSaveForm, useTrashForm } from "./hooks";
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
  const setTab = (t: string) => router.replace(t === "questions" ? pathname : `${pathname}?tab=${t}`, { scroll: false });
  const save = useSaveForm(id);
  const trash = useTrashForm();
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
  if (isPending || !form) {
    return (
      <div className="space-y-4 p-6">
        <Skeleton className="h-10 w-72" />
        <Skeleton className="h-9 w-96" />
        <Skeleton className="h-40 max-w-3xl" />
        <Skeleton className="h-40 max-w-3xl" />
      </div>
    );
  }
  const toggleAccepting = () =>
    save.mutate(
      { version: form.version, accepting: !form.accepting },
      { onSuccess: (f) => toast.success(f.accepting ? "The form is taking responses again" : "The form is closed to new responses"), onError: (e) => toast.error(errorText(e, "Couldn't change the form")) },
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader
        title={
          <span className="flex items-center gap-2">
            <span className="truncate">{form.title}</span>
            {!form.accepting ? <Badge variant="secondary">Closed</Badge> : null}
          </span>
        }
        description={`${form.response_count} ${form.response_count === 1 ? "response" : "responses"}${form.ticket_enabled ? " · every response becomes a ticket" : ""}`}
        icon={<PageIcon icon={ClipboardList} />}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => copyText(formLink(form.slug), "Form link")}><Copy /> Copy link</Button>
            <Button variant="outline" size="sm" asChild>
              <a href={`/f/${form.slug}`} target="_blank" rel="noreferrer"><Eye /> Open form</a>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm" aria-label="More actions"><MoreHorizontal /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onSelect={toggleAccepting}>
                  {form.accepting ? <><PauseCircle /> Stop taking responses</> : <><PlayCircle /> Take responses again</>}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() =>
                    trash.mutate(form.id, {
                      onSuccess: () => {
                        toast.success(`${form.title} moved to Trash`, { description: "Its link stops working. Restore it from Forms within 30 days." });
                        router.push("/forms");
                      },
                      onError: (e) => toast.error(errorText(e, "Couldn't move the form to Trash")),
                    })
                  }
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
      <div className="flex-1 bg-muted/20 px-4 py-6 md:px-6">
        {tab === "questions" ? <FormBuilder form={form} /> : null}
        {tab === "sharing" ? <FormSharing form={form} /> : null}
        {tab === "tickets" ? <FormTickets form={form} /> : null}
        {tab === "responses" ? <FormResponses form={form} /> : null}
      </div>
    </div>
  );
}
