"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, ExternalLink, Mail } from "lucide-react";
import { toast } from "sonner";
import { AppCard, AppPanel, type CardStatus } from "@/components/integrations/app-cards";
import { AppCardGridSkeleton } from "@/components/app/skeletons";
import { SettingsPage } from "@/components/settings/settings-nav";
import { PendingButton } from "@/components/common/pending-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { del, get, patch, post, put } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import { relativeTime } from "@/lib/shared/dates";
import { BrandLogo, type Brand } from "@/components/integrations/brand-logo";
import { EMAIL_PRESETS, SMTP_PORTS, emailDocsUrl, emailPreset } from "@/lib/shared/email-presets";

export type EmailView =
  | { connected: false; version: number }
  | {
      connected: true;
      enabled: boolean;
      preset: string;
      host: string;
      port: 465 | 587;
      username: string;
      has_password: boolean;
      from_name: string;
      from_address: string;
      status: "ok" | "failing";
      last_error: string | null;
      last_checked_at: string | null;
      failing_since: string | null;
      version: number;
      updated_at: string | null;
    };

const KEY = ["admin-email"];

/** The card's status line: green "Connected", "Failing" with the reason, or "Off". */
export function emailStatus(v: EmailView | undefined): CardStatus {
  if (!v?.connected) return { label: "Not set up", tone: "off" };
  if (v.status === "failing") return { label: "Failing", tone: "muted" };
  if (!v.enabled) return { label: "Off", tone: "off" };
  return { label: "Connected", tone: "on" };
}

/** Settings › Email: one SMTP account that sends Workloop's emails for the whole workspace. */
/** Providers whose logo we may show (see public/brands/README.md); the rest get the plain mail icon. */
const PRESET_BRANDS: Record<string, Brand> = { resend: "resend", mailgun: "mailgun", postmark: "postmark" };
function presetBrand(id: string): Brand {
  return PRESET_BRANDS[id] ?? "email";
}

export function EmailAdmin() {
  const q = useQuery({ queryKey: KEY, queryFn: ({ signal }) => get<EmailView>("/admin/email", signal) });
  return (
    <SettingsPage
      title="Email"
      description="Connect your own email account (SMTP) so Workloop can send notification emails. One connection for the whole workspace; every project uses it."
    >
      {q.isPending ? <AppCardGridSkeleton count={1} /> : q.error ? <p className="text-sm text-destructive">{q.error.message}</p> : <EmailCard view={q.data} />}
    </SettingsPage>
  );
}

function EmailCard({ view }: { view: EmailView }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const status = emailStatus(view);
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => patch<EmailView>("/admin/email", { version: view.version, enabled }),
    onSuccess: (r) => {
      qc.setQueryData(KEY, r);
      toast.success(r.connected && r.enabled ? "Email turned on" : "Email turned off");
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't change it")),
  });
  const facts = view.connected
    ? [`From ${view.from_name} <${view.from_address}>`, view.last_checked_at ? `checked ${relativeTime(view.last_checked_at)}` : null].filter(Boolean)
    : [];
  const sw = view.connected ? (
    <Switch aria-label="Email on or off" checked={view.enabled} disabled={toggle.isPending} onCheckedChange={(v) => toggle.mutate(v)} />
  ) : null;
  return (
    <>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <AppCard
          {...(view.connected ? { brand: presetBrand(view.preset) } : { icon: <Mail className="size-5" /> })}
          name="Email (SMTP)"
          status={status}
          text={
            view.connected
              ? `${view.preset === "other" ? "SMTP server" : emailPreset(view.preset).label} · ${view.host}:${view.port}`
              : "Gmail, Google Workspace, Microsoft 365, Zoho, Resend, SendGrid, Mailgun, Postmark, Amazon SES or any SMTP server."
          }
          testId="email-card"
          onOpen={() => setOpen(true)}
          summary={
            view.connected && view.status === "failing" ? (
              <span className="text-destructive">{view.last_error ?? "Sending failed"}</span>
            ) : facts.length ? (
              <span className="text-foreground">{facts.join(" · ")}</span>
            ) : null
          }
          action={
            <span className="flex items-center gap-2">
              <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => setOpen(true)}>
                {view.connected ? "Manage" : "Set up"}
              </Button>
              {sw}
            </span>
          }
        />
      </ul>
      <AppPanel
        open={open}
        onClose={() => setOpen(false)}
        icon={<Mail className="size-5" />}
        name="Email (SMTP)"
        status={status}
        text="Workloop sends notification emails through this account. Nothing is saved until Workloop logs in and a test email reaches you."
        aside={sw}
        testId="email-panel"
        note={
          view.connected && view.status === "failing" ? (
            <p className="mt-2 flex gap-1.5 text-xs text-destructive">
              <CircleAlert className="mt-px size-3.5 shrink-0" />
              <span>
                Sending is paused: {view.last_error ?? "the server refused the connection"}
                {view.failing_since ? ` (since ${relativeTime(view.failing_since)})` : ""}. Fix the settings below and save, or send a test once it&apos;s fixed.
              </span>
            </p>
          ) : null
        }
      >
        <EmailForm view={view} onDone={() => setOpen(false)} />
      </AppPanel>
    </>
  );
}

function EmailForm({ view, onDone }: { view: EmailView; onDone: () => void }) {
  const qc = useQueryClient();
  const saved = view.connected ? view : null;
  const [preset, setPreset] = useState(saved?.preset ?? "gmail");
  const [host, setHost] = useState(saved?.host ?? emailPreset("gmail").host);
  const [port, setPort] = useState<465 | 587>(saved?.port ?? emailPreset("gmail").port);
  const [username, setUsername] = useState(saved?.username ?? "");
  const [password, setPassword] = useState("");
  const [fromName, setFromName] = useState(saved?.from_name ?? "Workloop");
  const [fromAddress, setFromAddress] = useState(saved?.from_address ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [confirmOff, setConfirmOff] = useState(false);
  const p = emailPreset(preset);

  const pick = (id: string) => {
    const next = emailPreset(id);
    setPreset(id);
    if (next.id !== "other") {
      setHost(next.host);
      setPort(next.port);
    } else if (EMAIL_PRESETS.some((p) => p.host && p.host === host)) {
      // Leaving a provider: clear its server and use the usual port, but keep a server typed by hand.
      setHost("");
      setPort(next.port);
    }
    setProblem(null);
  };

  const save = useMutation({
    mutationFn: () =>
      put<EmailView & { test_sent_to: string }>("/admin/email", {
        version: view.version,
        preset,
        host,
        port,
        username,
        ...(password ? { password } : {}),
        from_name: fromName,
        from_address: fromAddress,
        enabled: saved?.enabled ?? true,
      }),
    onSuccess: (r) => {
      qc.setQueryData(KEY, r);
      qc.invalidateQueries({ queryKey: ["email-status"] });
      setPassword("");
      setProblem(null);
      toast.success("Email connected", { description: `A test email went to ${r.test_sent_to}.` });
      onDone();
    },
    onError: (e: Error) => setProblem(errorText(e)),
  });
  const test = useMutation({
    mutationFn: () => post<EmailView & { test_sent_to: string }>("/admin/email/test"),
    onSuccess: (r) => {
      qc.setQueryData(KEY, r);
      setProblem(null);
      toast.success("Test email sent", { description: `Check ${r.test_sent_to}.` });
    },
    onError: (e: Error) => {
      setProblem(errorText(e));
      void qc.invalidateQueries({ queryKey: KEY });
    },
  });
  const remove = useMutation({
    mutationFn: () => del<EmailView>("/admin/email"),
    onSuccess: (r) => {
      qc.setQueryData(KEY, r);
      qc.invalidateQueries({ queryKey: ["email-status"] });
      toast.success("Email disconnected");
      onDone();
    },
    onError: (e: Error) => toast.error(errorText(e, "Couldn't disconnect")),
  });

  const ready = host.trim() && username.trim() && fromName.trim() && fromAddress.trim() && (password || saved?.has_password);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) save.mutate();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="email-preset">Provider</Label>
        <Select value={preset} onValueChange={pick}>
          <SelectTrigger id="email-preset" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {EMAIL_PRESETS.map((x) => (
              <SelectItem key={x.id} value={x.id}>
                <BrandLogo brand={presetBrand(x.id)} className="size-4" />
                {x.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <a href={emailDocsUrl(preset)} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground underline decoration-foreground/20 underline-offset-2 hover:text-foreground hover:decoration-foreground/50">
          Don&apos;t know where to get these? See the {p.id === "other" ? "email" : p.label} guide <ExternalLink className="size-3" />
        </a>
      </div>

      <div className="grid grid-cols-[1fr_7rem] gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="email-host">Server</Label>
          <Input id="email-host" value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.example.com" autoComplete="off" spellCheck={false} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="email-port">Port</Label>
          <Select value={String(port)} onValueChange={(v) => setPort(Number(v) as 465 | 587)}>
            <SelectTrigger id="email-port" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SMTP_PORTS.map((n) => (
                <SelectItem key={n} value={String(n)}>{n}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">465 uses a secure connection from the start; 587 switches to one (STARTTLS). Port 25 isn&apos;t supported.</p>

      <div className="grid gap-1.5">
        <Label htmlFor="email-user">Username</Label>
        <Input id="email-user" value={username} onChange={(e) => setUsername(e.target.value)} placeholder={p.userHint} autoComplete="off" spellCheck={false} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="email-pass">Password</Label>
        <Input
          id="email-pass"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder={saved?.has_password ? "Saved. Leave empty to keep it" : p.passwordHint}
          autoComplete="new-password"
        />
        <p className="text-xs text-muted-foreground">{p.passwordHint}. Stored encrypted; never shown again.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="email-from-name">From name</Label>
          <Input id="email-from-name" value={fromName} onChange={(e) => setFromName(e.target.value)} maxLength={100} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="email-from">From address</Label>
          <Input id="email-from" type="email" value={fromAddress} onChange={(e) => setFromAddress(e.target.value)} placeholder="team@example.com" autoComplete="off" />
        </div>
      </div>
      <p className="-mt-2 text-xs text-muted-foreground">Most providers only send from your own address or a domain you&apos;ve verified with them.</p>

      {problem ? (
        <p role="alert" className="flex gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 p-2.5 text-ui text-destructive">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <span>{problem}</span>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <PendingButton type="submit" pending={save.isPending} disabled={!ready}>
          {saved ? "Save and send a test email" : "Connect and send a test email"}
        </PendingButton>
        {saved ? (
          <PendingButton type="button" variant="outline" pending={test.isPending} onClick={() => test.mutate()}>
            Send a test email
          </PendingButton>
        ) : null}
        {saved ? (
          confirmOff ? (
            <span className="ml-auto flex items-center gap-2 text-ui">
              Disconnect email?
              <PendingButton type="button" size="sm" variant="destructive" pending={remove.isPending} onClick={() => remove.mutate()}>Disconnect</PendingButton>
              <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmOff(false)}>Keep</Button>
            </span>
          ) : (
            <Button type="button" variant="ghost" className="ml-auto text-muted-foreground" onClick={() => setConfirmOff(true)}>
              Disconnect
            </Button>
          )
        ) : null}
      </div>
    </form>
  );
}
