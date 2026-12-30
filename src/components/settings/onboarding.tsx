"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { ArrowLeft, ArrowRight, Building2, Check, FolderKanban, Link2, Mail, PartyPopper, Plus, Sparkles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ChoiceCards } from "@/components/projects/form-bits";
import { METHOD_OPTIONS } from "@/components/projects/create-project-dialog";
import { parsePointScale } from "@/components/projects/constants";
import { WorkloopMark } from "@/components/app/shell/app-sidebar";
import { ApiClientError, get, patch, post } from "@/lib/client/api";
import { isAdmin, qk, useMe, useProjects } from "@/lib/client/hooks";
import type { Me, Row } from "@/lib/client/types";
import { projectKey, suggestKey } from "@/lib/shared/schemas";
import { parseInviteEmails } from "@/lib/shared/invite-email";
import { cn } from "@/lib/utils";
import { sk, useWorkspaceSettings, type WorkspaceSettings } from "./hooks";
import { LogoPicker } from "./general";
import { CopyLink, InviteEmailAddresses, InviteEmailResults, inviteEmailError, useCreateInvite, useEmailInvites } from "./invite-dialog";
import { trackUsage } from "@/lib/client/usage";

const STEPS = [
  { id: "company", label: "Company", icon: Building2 },
  { id: "project", label: "First project", icon: FolderKanban },
  { id: "invite", label: "Invite your team", icon: Users },
] as const;

/** First-run onboarding for owners and admins (shown until workspace_settings.onboarded is true). */
export function Onboarding() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: me, isFetchedAfterMount: meFresh } = useMe();
  const admin = isAdmin(me);
  const { data: settings } = useWorkspaceSettings(admin);
  const { data: projects = [] } = useProjects();
  const [step, setStep] = useState(0);
  const [company, setCompany] = useState<string | null>(null);
  const [project, setProject] = useState<Pick<Row<"projects">, "key" | "name"> | null>(null);
  const sendInvites = useEmailInvites();

  const finishing = useRef(false);
  useEffect(() => {
    // Decide only on fresh data: a cached copy from an earlier visit can be out of date,
    // and two quick redirects cancel each other's page loads.
    if (!me || !meFresh || finishing.current) return;
    if (!admin || me.workspace.onboarded) router.replace("/my-work");
  }, [me, meFresh, admin, router]);

  const finish = useMutation({
    mutationFn: async () => {
      const s = qc.getQueryData<WorkspaceSettings>(sk.settings) ?? settings;
      if (!s) throw new Error("Settings are still loading");
      return saveSettings(s.version, { onboarded: true });
    },
    onSuccess: ({ settings: s }) => {
      finishing.current = true;
      qc.setQueryData(sk.settings, s);
      qc.setQueryData<Me>(qk.me, (old) => (old ? { ...old, workspace: { ...old.workspace, onboarded: true, name: s.name, logo_path: s.logo_path } } : old));
      void qc.invalidateQueries({ queryKey: qk.me });
      toast.success("You're all set", { description: "Welcome to Workloop." });
      const target = project ?? projects[0];
      router.replace(target ? `/p/${target.key}/board` : "/projects");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't finish setup")),
  });

  if (!me || !admin || !settings) {
    return <FullScreen><div className="min-h-full bg-background" /></FullScreen>;
  }

  return (
    <FullScreen>
    <div className="min-h-full bg-muted/30">
      <div aria-hidden className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,var(--color-primary)/0.10,transparent_55%)]" />
      <div className="relative mx-auto flex min-h-full w-full max-w-2xl flex-col px-4 py-8 sm:py-12">
        <div className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><WorkloopMark className="size-5" /></span>
            Workloop
          </div>
          <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => { trackUsage("onboarding_skipped", ["company", "project", "invite"][step]); finish.mutate(); }} disabled={finish.isPending || sendInvites.isPending}>
            Skip setup
          </Button>
        </div>

        <ol className="mb-6 grid grid-cols-3 gap-2" aria-label="Setup steps">
          {STEPS.map((s, i) => (
            <li key={s.id} className="min-w-0">
              <div className={cn("h-1 rounded-full bg-border transition-colors", i <= step && "bg-primary")} />
              <p className={cn("mt-2 flex items-center gap-1.5 truncate text-xs text-muted-foreground", i === step && "font-medium text-foreground")}>
                {i < step ? <Check className="size-3.5 text-primary" /> : <s.icon className="size-3.5" />}
                <span className="truncate">{s.label}</span>
              </p>
            </li>
          ))}
        </ol>

        <div className="rounded-2xl border bg-card shadow-sm">
          {step === 0 ? (
            <CompanyStep settings={settings} onNext={(name) => { trackUsage("onboarding_step_completed", "company"); setCompany(name); setStep(1); }} />
          ) : step === 1 ? (
            <ProjectStep
              company={company ?? settings.name}
              settings={settings}
              created={project}
              existing={projects.length}
              onBack={() => setStep(0)}
              onNext={(p) => { trackUsage(p ? "onboarding_step_completed" : "onboarding_skipped", "project"); setProject(p); setStep(2); }}
            />
          ) : (
            <InviteStep send={sendInvites} onBack={() => setStep(1)} onFinish={() => { trackUsage("onboarding_step_completed", "invite"); finish.mutate(); }} finishing={finish.isPending} />
          )}
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">You can change all of this later in Settings.</p>
      </div>
    </div>
    </FullScreen>
  );
}

/** Cover the app shell (sidebar, top bar) so setup gets the whole screen. */
function FullScreen({ children }: { children: ReactNode }) {
  // The app shell renders only in the browser (after /me loads), so document exists here.
  if (typeof document === "undefined") return null;
  return createPortal(<div className="fixed inset-0 z-40 overflow-y-auto bg-background">{children}</div>, document.body);
}

function StepHeader({ icon: Icon, title, description }: { icon: typeof Building2; title: string; description: string }) {
  return (
    <div className="border-b px-5 py-5 sm:px-7">
      <span className="mb-3 flex size-8 items-center justify-center rounded-lg tint [--tint:var(--tone-violet)]"><Icon className="size-4" /></span>
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

/**
 * Save onboarding fields. If something else saved the settings in between (a logo upload,
 * another tab), fetch the newest version and try once more: onboarding only sets fields
 * the other save didn't touch.
 */
async function saveSettings(version: number, fields: Partial<Pick<WorkspaceSettings, "name" | "onboarded">>) {
  try {
    return await patch<{ settings: WorkspaceSettings }>("/settings", { version, ...fields });
  } catch (e) {
    if (!(e instanceof ApiClientError) || e.code !== "version_conflict") throw e;
    const fresh = await get<{ settings: WorkspaceSettings }>("/settings");
    return patch<{ settings: WorkspaceSettings }>("/settings", { version: fresh.settings.version, ...fields });
  }
}

function CompanyStep({ settings, onNext }: { settings: WorkspaceSettings; onNext: (name: string) => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState(settings.name === "Workloop" ? "" : settings.name);
  const save = useMutation({
    mutationFn: () => saveSettings((qc.getQueryData<WorkspaceSettings>(sk.settings) ?? settings).version, { name: name.trim() }),
    onSuccess: ({ settings: s }) => {
      qc.setQueryData(sk.settings, s);
      void qc.invalidateQueries({ queryKey: qk.me });
      onNext(s.name);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't save the workspace name")),
  });
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (!name.trim()) return; if (name.trim() === settings.name) onNext(settings.name); else save.mutate(); }}>
      <StepHeader icon={Sparkles} title="Welcome! Let's set up your workspace" description="Three quick steps and your team can start planning." />
      <div className="space-y-5 px-5 py-6 sm:px-7">
        <div className="space-y-1.5">
          <Label htmlFor="ob-company">Company or team name</Label>
          <Input id="ob-company" autoFocus value={name} maxLength={80} placeholder="e.g. Acme Labs" onChange={(e) => setName(e.target.value)} className="h-10 text-base" />
        </div>
        <div className="space-y-1.5">
          <Label>Logo <span className="font-normal text-muted-foreground">(optional)</span></Label>
          <LogoPicker s={{ logo_path: settings.logo_path, name: name || settings.name }} compact />
        </div>
      </div>
      <div className="flex justify-end border-t px-5 py-4 sm:px-7">
        <Button type="submit" disabled={!name.trim() || save.isPending}>{save.isPending ? <ButtonSpinner /> : null} Continue <ArrowRight /></Button>
      </div>
    </form>
  );
}

function ProjectStep({
  company, settings, created, existing, onBack, onNext,
}: {
  company: string;
  settings: WorkspaceSettings;
  created: Pick<Row<"projects">, "key" | "name"> | null;
  existing: number;
  onBack: () => void;
  onNext: (p: Pick<Row<"projects">, "key" | "name"> | null) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState(created?.name ?? "");
  const [keyInput, setKeyInput] = useState<string | null>(created?.key ?? null);
  const [method, setMethod] = useState<"scrum" | "kanban">("scrum");
  const [days, setDays] = useState(String(settings.default_sprint_days || 14));
  const [scaleText, setScaleText] = useState((settings.default_point_scale?.length ? settings.default_point_scale : [1, 2, 3, 5, 8, 13]).join(", "));
  const suggested = suggestKey(company || name || "");
  const key = keyInput ?? suggested;
  const keyCheck = projectKey.safeParse(key);
  const daysNum = Number(days);
  const daysOk = Number.isInteger(daysNum) && daysNum >= 1 && daysNum <= 60;
  const scale = parsePointScale(scaleText);
  const valid = name.trim().length > 0 && keyCheck.success && daysOk && !!scale;

  const create = useMutation({
    mutationFn: () =>
      post<{ project: Row<"projects"> }>("/projects", {
        name: name.trim(), key, method, visibility: "workspace", estimate_type: "points",
        sprint_days: daysNum, point_scale: scale ?? undefined, icon: "rocket", color: "#18181b",
      }),
    onSuccess: ({ project }) => {
      void qc.invalidateQueries({ queryKey: qk.projects });
      toast.success(`${project.name} is ready`, { description: `Tickets will be numbered ${project.key}-1, ${project.key}-2…` });
      onNext({ key: project.key, name: project.name });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't create the project")),
  });

  return (
    <form onSubmit={(e) => { e.preventDefault(); if (created) onNext(created); else if (valid) create.mutate(); }}>
      <StepHeader icon={FolderKanban} title="Create your first project" description="A project holds the tickets, board and sprints for one product or team." />
      <div className="space-y-5 px-5 py-6 sm:px-7">
        {created ? (
          <div className="flex items-center gap-3 rounded-xl border bg-muted/40 px-4 py-3 text-sm">
            <Check className="size-4 text-success" />
            <span><span className="font-medium">{created.name}</span> was created with key <span className="font-mono font-medium">{created.key}</span>.</span>
          </div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8.5rem]">
              <div className="space-y-1.5">
                <Label htmlFor="ob-project">Project name</Label>
                <Input id="ob-project" autoFocus value={name} maxLength={120} placeholder="e.g. Website relaunch" onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ob-key">Ticket key</Label>
                <Input id="ob-key" value={key} maxLength={6} className="font-mono tracking-wider uppercase" onChange={(e) => setKeyInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))} aria-invalid={!keyCheck.success} />
              </div>
              <p className={cn("-mt-1 text-xs sm:col-span-2", keyCheck.success ? "text-muted-foreground" : "text-destructive")}>
                {keyCheck.success ? <>Tickets will look like <span className="font-mono font-medium text-foreground">{key}-1</span>. Suggested from your company name; change it if you like.</> : keyCheck.error.issues[0]?.message}
              </p>
            </div>
            <div className="space-y-2">
              <Label>How does this team work?</Label>
              <ChoiceCards name="Method" value={method} onChange={setMethod} options={METHOD_OPTIONS} />
            </div>
            <div className="grid gap-4 rounded-xl border bg-muted/30 p-4 sm:grid-cols-2">
              {method === "scrum" ? (
                <div className="space-y-1.5">
                  <Label htmlFor="ob-days">Sprint length</Label>
                  <div className="flex items-center gap-2">
                    <Input id="ob-days" inputMode="numeric" className="w-20 bg-background" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} aria-invalid={!daysOk} />
                    <span className="text-sm text-muted-foreground">days</span>
                  </div>
                </div>
              ) : null}
              <div className={cn("space-y-1.5", method === "kanban" && "sm:col-span-2")}>
                <Label htmlFor="ob-scale">Story point scale</Label>
                <Input id="ob-scale" value={scaleText} className="bg-background" onChange={(e) => setScaleText(e.target.value)} aria-invalid={!scale} />
                {!scale ? <p className="text-xs text-destructive">Whole numbers separated by commas</p> : null}
              </div>
            </div>
          </>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t px-5 py-4 sm:px-7">
        <Button type="button" variant="ghost" onClick={onBack}><ArrowLeft /> Back</Button>
        <div className="flex items-center gap-2">
          {!created && existing > 0 ? <Button type="button" variant="ghost" className="text-muted-foreground" onClick={() => onNext(null)}>Skip</Button> : null}
          <Button type="submit" disabled={(!created && !valid) || create.isPending}>{create.isPending ? <ButtonSpinner /> : null} {created ? "Continue" : "Create project"} <ArrowRight /></Button>
        </div>
      </div>
    </form>
  );
}

function InviteStep({ send, onBack, onFinish, finishing }: {
  send: ReturnType<typeof useEmailInvites>;
  onBack: () => void;
  onFinish: () => void;
  finishing: boolean;
}) {
  const create = useCreateInvite();
  const [role, setRole] = useState<"member" | "admin">("member");
  const [addresses, setAddresses] = useState("");
  const [links, setLinks] = useState<{ link: string; role: string }[]>([]);
  const parsed = parseInviteEmails(addresses);
  const addressError = inviteEmailError(parsed);
  const pending = create.isPending || send.isPending || finishing;
  return (
    <div>
      <StepHeader icon={Users} title="Invite your team" description="Send invitations by email or create a one-time link to share. Invite links expire in 7 days." />
      <div className="space-y-4 px-5 py-6 sm:px-7">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <Label>Role</Label>
            <Select value={role} disabled={pending} onValueChange={(v) => setRole(v as typeof role)}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="member">Member · works in projects</SelectItem>
                <SelectItem value="admin">Admin · also manages people and settings</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button type="button" variant="outline" onClick={() => create.mutate({ role }, { onSuccess: (r) => setLinks((l) => [{ link: r.link, role }, ...l]) })} disabled={pending}>
            {create.isPending ? <ButtonSpinner /> : links.length ? <Plus /> : <Link2 />} {links.length ? "Another link" : "Create invite link"}
          </Button>
        </div>
        {links.length > 0 ? (
          <ul className="space-y-3">
            {links.map((l) => (
              <li key={l.link} className="space-y-1.5 rounded-xl border bg-muted/30 p-3">
                <p className="text-xs text-muted-foreground">Invite as <span className="font-medium text-foreground capitalize">{l.role}</span></p>
                <CopyLink link={l.link} />
              </li>
            ))}
          </ul>
        ) : null}
        {send.data ? (
          <div className="space-y-3">
            <InviteEmailResults results={send.data.results} />
            <Button type="button" variant="outline" disabled={pending} onClick={() => { send.reset(); setAddresses(""); }}>Invite more people</Button>
          </div>
        ) : (
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            if (!pending && parsed.addresses.length && !addressError) send.mutate({ role, emails: parsed.addresses });
          }}>
            <InviteEmailAddresses id="onboard-invite-addresses" value={addresses} onChange={setAddresses} disabled={pending} error={addressError} />
            {send.isError ? <p role="alert" className="text-sm text-destructive">{errorText(send.error, "Couldn't send invitations")}</p> : null}
            <Button type="submit" disabled={pending || !parsed.addresses.length || !!addressError}>
              {send.isPending ? <ButtonSpinner /> : <Mail />} Send invitations
            </Button>
          </form>
        )}
      </div>
      <div className="flex items-center justify-between gap-2 border-t px-5 py-4 sm:px-7">
        <Button type="button" variant="ghost" onClick={onBack} disabled={pending}><ArrowLeft /> Back</Button>
        <Button type="button" onClick={onFinish} disabled={pending}>
          {finishing ? <ButtonSpinner /> : <PartyPopper />} {links.length || send.data ? "Finish setup" : "Skip and finish"}
        </Button>
      </div>
    </div>
  );
}
