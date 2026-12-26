"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Copy, FolderKanban, Globe, ShieldCheck, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PendingButton } from "@/components/common/pending-button";
import { ProjectIcon } from "@/components/common/item-meta";
import { ChoiceCards, FieldRow } from "@/components/projects/form-bits";
import { errorText } from "@/lib/client/action-toast";
import { useProjects } from "@/lib/client/hooks";
import type { FormAccess } from "@/lib/shared/forms";
import { formLink, useSaveForm } from "./hooks";
import { copyText } from "./form-editor";
import type { Form } from "./types";
import { SendToChat } from "./send-to-chat";

const ACCESS_OPTIONS: { value: FormAccess; title: string; description: string; icon: React.ReactNode }[] = [
  { value: "workspace", title: "Workspace members", description: "Anyone in your workspace, signed in. Guests can't open it.", icon: <Users /> },
  { value: "project", title: "One project's members", description: "Only people who can see the project you pick, guests included.", icon: <FolderKanban /> },
  { value: "public", title: "Anyone with the link", description: "No sign-in. Good for customers and outside teams.", icon: <Globe /> },
];

/** Sharing tab: who can fill the form, its link, whether it takes responses, and the thank-you message. */
export function FormSharing({ form }: { form: Form }) {
  const save = useSaveForm(form.id);
  const { data: projects = [] } = useProjects();
  const live = projects.filter((p) => !p.archived_at);
  const [access, setAccess] = useState<FormAccess>(form.access);
  const [projectId, setProjectId] = useState<string | null>(form.access_project_id);
  const [thanks, setThanks] = useState(form.thank_you);
  const link = formLink(form.slug);

  const saveAccess = (a: FormAccess, pid: string | null) => {
    setAccess(a);
    setProjectId(pid);
    if (a === "project" && !pid) return; // wait for a project
    save.mutate(
      { version: form.version, access: a, access_project_id: a === "project" ? pid : null },
      {
        onSuccess: () => toast.success(a === "public" ? "Anyone with the link can fill this form" : a === "project" ? "Only that project's members can fill this form" : "Workspace members can fill this form"),
        onError: (e) => {
          setAccess(form.access);
          setProjectId(form.access_project_id);
          toast.error(errorText(e, "Couldn't change who can fill the form"));
        },
      },
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6" data-testid="form-sharing">
      <div className="rounded-xl border bg-card">
        <div className="divide-y px-4 md:px-6">
          <FieldRow label="Who can fill it" hint="You and workspace admins always see the responses, whoever fills the form.">
            <div className="space-y-3">
              <ChoiceCards value={access} onChange={(v) => saveAccess(v, v === "project" ? projectId : null)} options={ACCESS_OPTIONS} name="Who can fill it" className="sm:grid-cols-1 lg:grid-cols-1" />
              {access === "project" ? (
                <Select value={projectId ?? undefined} onValueChange={(v) => saveAccess("project", v)}>
                  <SelectTrigger className="w-full sm:w-80" aria-label="Project">
                    <SelectValue placeholder="Pick a project" />
                  </SelectTrigger>
                  <SelectContent>
                    {live.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        <ProjectIcon project={p} className="size-4 text-[8px]" /> {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>
          </FieldRow>
          <FieldRow label="Form link" hint="Send it in chat, email or put it on your site. The link stays the same when you edit the form.">
            <div className="flex gap-2">
              <Input readOnly value={link} className="font-mono text-xs" aria-label="Form link" onFocus={(e) => e.target.select()} />
              <Button variant="outline" onClick={() => copyText(link, "Form link")}><Copy /> Copy</Button>
            </div>
            {!form.published_at ? (
              <p className="mt-2 text-xs text-warning" data-testid="link-not-published">The link won&apos;t work until you publish the form.</p>
            ) : null}
            {access === "public" ? (
              <p className="mt-2 flex items-start gap-1.5 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
                Public forms have a hidden spam trap, and each address can send at most 10 responses every 10 minutes. Visitors see your thank-you message only.
              </p>
            ) : null}
          </FieldRow>
          <FieldRow label="Send to chat" hint="Post the form in a Slack or Teams channel. People fill it there, and Workloop replies with the ticket it made.">
            <SendToChat form={form} />
            {!form.published_at ? (
              <p className="mt-2 text-xs text-muted-foreground">Publish the form to send it.</p>
            ) : !form.accepting ? (
              <p className="mt-2 text-xs text-muted-foreground">Turn on Taking responses to send the form.</p>
            ) : null}
          </FieldRow>
          <FieldRow label="Taking responses" hint="Turn off to close the form. The link then says it isn't taking responses.">
            <label className="flex h-9 cursor-pointer items-center gap-3 text-sm">
              <Switch
                checked={form.accepting}
                onCheckedChange={(accepting) =>
                  save.mutate({ version: form.version, accepting }, { onError: (e) => toast.error(errorText(e, "Couldn't change the form")) })
                }
                aria-label="Taking responses"
              />
              {form.accepting ? "Open" : "Closed"}
            </label>
          </FieldRow>
          <FieldRow label="Thank-you message" hint="Shown after someone sends the form." htmlFor="form-thanks">
            <Textarea id="form-thanks" value={thanks} onChange={(e) => setThanks(e.target.value)} maxLength={1000} rows={3} placeholder="Thanks! Your response was sent." />
            <div className="mt-2 flex justify-end">
              <PendingButton
                size="sm"
                variant="outline"
                disabled={thanks === form.thank_you}
                pending={save.isPending && thanks !== form.thank_you}
                onClick={() => save.mutate({ version: form.version, thank_you: thanks }, { onSuccess: () => toast.success("Thank-you message saved"), onError: (e) => toast.error(errorText(e, "Couldn't save the message")) })}
              >
                Save message
              </PendingButton>
            </div>
          </FieldRow>
        </div>
      </div>
    </div>
  );
}
