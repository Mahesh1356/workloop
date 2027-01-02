"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Copy, FolderKanban, Globe, Heart, Inbox, Link2, MessagesSquare, ShieldCheck, Users, X } from "lucide-react";
import { PickerCheck, PickerTrigger } from "@/components/ui/picker-trigger";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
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
  { value: "project", title: "Members of chosen projects", description: "Only people who can see one of the projects you pick, guests included.", icon: <FolderKanban /> },
  { value: "public", title: "Anyone with the link", description: "No sign-in. Good for customers and outside teams.", icon: <Globe /> },
];

/** Sharing tab: who can fill the form, its link, whether it takes responses, and the thank-you message. */
export function FormSharing({ form }: { form: Form }) {
  const save = useSaveForm(form.id);
  const { data: projects = [] } = useProjects();
  const live = projects.filter((p) => !p.archived_at);
  const [access, setAccess] = useState<FormAccess>(form.access);
  const [projectIds, setProjectIds] = useState<string[]>(form.access_project_ids ?? []);
  const [thanks, setThanks] = useState(form.thank_you);
  const link = formLink(form.slug);

  const saveAccess = (a: FormAccess, ids: string[]) => {
    setAccess(a);
    setProjectIds(ids);
    if (a === "project" && !ids.length) return; // wait for a project
    save.mutate(
      { version: form.version, access: a, access_project_ids: a === "project" ? ids : [] },
      {
        onSuccess: () =>
          toast.success(
            a === "public" ? "Anyone with the link can fill this form" : a === "project" ? (ids.length === 1 ? "Only that project's members can fill this form" : `Members of ${ids.length} projects can fill this form`) : "Workspace members can fill this form",
          ),
        onError: (e) => {
          setAccess(form.access);
          setProjectIds(form.access_project_ids ?? []);
          toast.error(errorText(e, "Couldn't change who can fill the form"));
        },
      },
    );
  };

  return (
    <div className="space-y-6" data-testid="form-sharing">
      <div className="rounded-xl border bg-card">
        <div className="divide-y px-4 md:px-6">
          <FieldRow icon={<Users />} tone="cyan" label="Who can fill it" hint="You and workspace admins always see the responses, whoever fills the form.">
            <div className="space-y-3">
              <ChoiceCards value={access} onChange={(v) => saveAccess(v, v === "project" ? projectIds : [])} options={ACCESS_OPTIONS} name="Who can fill it" className="sm:grid-cols-1 lg:grid-cols-1" />
              {access === "project" ? (
                <ProjectsPicker
                  projects={live}
                  value={projectIds}
                  onChange={(ids) => {
                    if (!ids.length) {
                      setProjectIds([]);
                      return; // keep the saved list until another project is picked
                    }
                    saveAccess("project", ids);
                  }}
                />
              ) : null}
            </div>
          </FieldRow>
          <FieldRow icon={<Link2 />} tone="blue" label="Form link" hint="Send it in chat, email or put it on your site. The link stays the same when you edit the form.">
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
          <FieldRow icon={<MessagesSquare />} tone="violet" label="Send to chat" hint="Post the form in a Slack or Teams channel. People fill it there, and Workloop replies with the ticket it made.">
            <SendToChat form={form} />
            {!form.published_at ? (
              <p className="mt-2 text-xs text-muted-foreground">Publish the form to send it.</p>
            ) : !form.accepting ? (
              <p className="mt-2 text-xs text-muted-foreground">Turn on Taking responses to send the form.</p>
            ) : null}
          </FieldRow>
          <FieldRow icon={<Inbox />} tone="green" label="Taking responses" hint="Turn off to close the form. The link then says it isn't taking responses.">
            <label className="flex h-9 cursor-pointer items-center gap-3 text-sm">
              <Switch
                checked={form.accepting}
                pending={save.isPending && save.variables?.accepting !== undefined}
                onCheckedChange={(accepting) =>
                  save.mutate({ version: form.version, accepting }, { onError: (e) => toast.error(errorText(e, "Couldn't change the form")) })
                }
                aria-label="Taking responses"
              />
              {form.accepting ? "Open" : "Closed"}
            </label>
          </FieldRow>
          <FieldRow icon={<Heart />} tone="pink" label="Thank-you message" hint="Shown after someone sends the form." htmlFor="form-thanks">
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

type PickProject = { id: string; name: string; key: string; color?: string | null; icon?: string | null };

/**
 * Pick one or more projects: a searchable checklist, with the picked ones shown as chips.
 * Ticks in the list are saved once, when it closes; removing a chip saves at once.
 */
function ProjectsPicker({ projects, value, onChange }: { projects: PickProject[]; value: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const [ticks, setTicks] = useState<string[] | null>(null);
  const shown = ticks ?? value;
  const picked = shown.map((id) => projects.find((p) => p.id === id)).filter((p): p is PickProject => !!p);
  const toggle = (id: string) => setTicks((t) => {
    const cur = t ?? value;
    return cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
  });
  const openChange = (o: boolean) => {
    setOpen(o);
    if (o) setTicks(value);
    else {
      if (ticks && (ticks.length !== value.length || ticks.some((x) => !value.includes(x)))) onChange(ticks);
      setTicks(null);
    }
  };
  const remove = (id: string) => onChange(value.filter((x) => x !== id));
  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={openChange}>
        <PopoverTrigger asChild>
          <PickerTrigger aria-expanded={open} aria-label="Projects" placeholder={!picked.length} className="sm:w-80">
            {picked.length ? `${picked.length} ${picked.length === 1 ? "project" : "projects"} picked` : "Pick projects"}
          </PickerTrigger>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
          <Command>
            <CommandInput placeholder="Find a project…" />
            <CommandList>
              <CommandEmpty>No projects found.</CommandEmpty>
              <CommandGroup>
                {projects.map((p) => {
                  const on = shown.includes(p.id);
                  return (
                    <CommandItem key={p.id} value={`${p.name} ${p.key}`} onSelect={() => toggle(p.id)} aria-selected={on} data-checked={on}>
                      <ProjectIcon project={p} className="size-4 text-[8px]" />
                      <span className="flex-1 truncate">{p.name}</span>
                      <PickerCheck on={on} />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {picked.length ? (
        <ul className="flex flex-wrap gap-1.5" aria-label="Picked projects">
          {picked.map((p) => (
            <li key={p.id} className="inline-flex h-7 items-center gap-1.5 rounded-md border bg-muted/40 pr-1 pl-2 text-xs">
              <ProjectIcon project={p} className="size-3.5 text-[7px]" />
              <span className="max-w-40 truncate">{p.name}</span>
              <button
                type="button"
                aria-label={`Remove ${p.name}`}
                onClick={() => remove(p.id)}
                disabled={open || picked.length === 1}
                title={picked.length === 1 ? "Keep at least one project, or pick another option above" : undefined}
                className="rounded p-0.5 text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-40"
              >
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-warning">Pick at least one project to save.</p>
      )}
    </div>
  );
}
