"use client";

import { announceAccount } from "@/lib/client/account-sync";
import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Calendar, Globe, ImageIcon, ImagePlus, KeyRound, LogOut, Mail, MonitorSmartphone, ShieldCheck, ShieldOff, Smartphone, Trash2, User } from "lucide-react";
import { PickerCheck, PickerTrigger } from "@/components/ui/picker-trigger";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { pendingClass, pendingProps } from "@/components/common/pending";
import { errorText } from "@/lib/client/action-toast";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UserAvatar } from "@/components/common/user-avatar";
import { FieldRow } from "@/components/projects/form-bits";
import { errorMessage } from "@/components/projects/hooks";
import { del, get, patch, post } from "@/lib/client/api";
import { clearCache } from "@/lib/client/query";
import { qk, useMe } from "@/lib/client/hooks";
import { cn } from "@/lib/utils";
import { DATE_FORMATS, ROLE_LABEL, sk, useProfile, type Profile } from "./hooks";
import { Section, SettingsPage } from "./settings-nav";
import { AiTokensSection, ConnectedAppsSection } from "./ai-connection";
import { RecoveryCodesSection } from "./recovery-codes";
import { putImage, shrinkImage } from "./image-upload";
import { formatSample } from "./format";
import { relativeTime } from "@/lib/shared/dates";

export function ProfileSettings() {
  const { data: profile } = useProfile();
  return (
    <SettingsPage title="Profile" description="How you appear to your team, and how you sign in.">
      {profile ? <ProfileForm key={profile.version} p={profile} /> : <Skeleton className="h-72 rounded-xl" />}
      <PasswordSection />
      <RecoveryCodesSection />
      <TwoStepSection />
      <ConnectedAppsSection />
      <AiTokensSection />
      <PhonesSection />
      <SessionsSection />
    </SettingsPage>
  );
}

function useRefreshProfile() {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: sk.profile }), qc.invalidateQueries({ queryKey: qk.me }), qc.invalidateQueries({ queryKey: qk.people })]);
}

function ProfileForm({ p }: { p: Profile }) {
  const refresh = useRefreshProfile();
  const [name, setName] = useState(p.display_name);
  const [tz, setTz] = useState(p.time_zone);
  const [fmt, setFmt] = useState(p.date_format ?? "default");
  const changes: Record<string, unknown> = {};
  if (name.trim() !== p.display_name) changes.display_name = name.trim();
  if (tz !== p.time_zone) changes.time_zone = tz;
  if ((fmt === "default" ? null : fmt) !== p.date_format) changes.date_format = fmt === "default" ? null : fmt;
  const dirty = Object.keys(changes).length > 0;
  const save = useMutation({
    mutationFn: () => patch("/profile", { version: p.version, ...changes }),
    onSuccess: () => toast.success("Profile saved"),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: refresh,
  });
  const reset = () => { setName(p.display_name); setTz(p.time_zone); setFmt(p.date_format ?? "default"); };
  return (
    <form className="rounded-xl border bg-card" onSubmit={(e) => { e.preventDefault(); if (dirty && name.trim()) save.mutate(); }}>
      <div className="divide-y px-4 md:px-5">
        <FieldRow icon={<ImageIcon />} tone="pink" label="Picture" hint="A square PNG, JPG or WebP looks best. We shrink it to 256 px.">
          <AvatarPicker p={p} />
        </FieldRow>
        <FieldRow icon={<User />} tone="blue" label="Name" hint="How teammates see you in tickets, mentions and comments." htmlFor="pf-name">
          <Input id="pf-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-invalid={!name.trim()} className="sm:max-w-sm" />
        </FieldRow>
        <FieldRow icon={<Mail />} tone="cyan" label="Email" hint="Ask an admin if this needs to change.">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="truncate">{p.email}</span>
            <Badge variant="outline" className="font-normal">{ROLE_LABEL[p.workspace_role]}</Badge>
          </div>
        </FieldRow>
        <FieldRow icon={<Globe />} tone="green" label="Time zone" hint="Times across Workloop are shown in this zone.">
          <TimeZonePicker value={tz} onChange={setTz} />
        </FieldRow>
        <FieldRow icon={<Calendar />} tone="violet" label="Date format">
          <Select value={fmt} onValueChange={setFmt}>
            <SelectTrigger className="w-full sm:w-64" aria-label="Date format"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="default">Workspace default</SelectItem>
              {DATE_FORMATS.map((f) => <SelectItem key={f} value={f}>{formatSample(f)} <span className="text-muted-foreground">· {f}</span></SelectItem>)}
            </SelectContent>
          </Select>
        </FieldRow>
      </div>
      <div className="flex items-center justify-end gap-2 rounded-b-xl border-t bg-muted/30 px-4 py-3 md:px-5">
        {dirty ? <span className="mr-auto text-xs text-muted-foreground">You have unsaved changes</span> : null}
        <Button type="button" variant="ghost" size="sm" disabled={!dirty || save.isPending} onClick={reset}>Discard</Button>
        <Button type="submit" size="sm" disabled={!dirty || !name.trim() || save.isPending}>{save.isPending ? <ButtonSpinner /> : null} Save changes</Button>
      </div>
    </form>
  );
}

function AvatarPicker({ p }: { p: Profile }) {
  const refresh = useRefreshProfile();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({
    mutationFn: async (f: File) => putImage("/profile/avatar", await shrinkImage(f, 256)),
    onSuccess: () => toast.success("Picture updated"),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: () => del("/profile/avatar"),
    onSuccess: () => toast.success("Picture removed"),
    onError: (e) => toast.error(errorText(e, "Couldn't remove the picture")),
    onSettled: refresh,
  });
  return (
    <div className="flex items-center gap-3">
      <span {...pendingProps(upload.isPending || remove.isPending)} className={pendingClass(upload.isPending || remove.isPending)}>
        <UserAvatar user={p} size="lg" />
      </span>
      <input ref={input} type="file" aria-label="Upload a profile picture" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) upload.mutate(f); }} />
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={upload.isPending}>
        {upload.isPending ? <ButtonSpinner /> : <ImagePlus />} {p.avatar_path ? "Replace" : "Upload"}
      </Button>
      {p.avatar_path ? (
        <PendingButton type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => remove.mutate()} pending={remove.isPending}><Trash2 /> <span className="sr-only sm:not-sr-only">Remove</span></PendingButton>
      ) : null}
    </div>
  );
}

function zoneOffset(tz: string) {
  try {
    const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(new Date()).find((x) => x.type === "timeZoneName");
    return part?.value.replace("GMT", "UTC") ?? "";
  } catch {
    return "";
  }
}

function TimeZonePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const zones = useMemo(() => {
    let list: string[] = [];
    try {
      list = (Intl as unknown as { supportedValuesOf: (k: string) => string[] }).supportedValuesOf("timeZone");
    } catch {
      list = [];
    }
    if (!list.includes("UTC")) list = ["UTC", ...list];
    return list.map((z) => ({ id: z, label: z.replace(/_/g, " "), offset: zoneOffset(z) }));
  }, []);
  const browser = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "UTC";
  return (
    <div className="flex flex-col items-start gap-1.5">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <PickerTrigger aria-expanded={open} aria-label="Time zone" className="sm:w-72">
            <span className="truncate">{value.replace(/_/g, " ")} {value !== "UTC" ? <span className="text-muted-foreground">{zoneOffset(value)}</span> : null}</span>
          </PickerTrigger>
        </PopoverTrigger>
        <PopoverContent className="w-72 p-0" align="start">
          <Command>
            <CommandInput placeholder="Search time zones…" />
            <CommandList>
              <CommandEmpty>No time zone found.</CommandEmpty>
              <CommandGroup>
                {zones.map((z) => (
                  <CommandItem key={z.id} value={`${z.label} ${z.offset}`} onSelect={() => { onChange(z.id); setOpen(false); }}>
                    <span className="min-w-0 flex-1 truncate">{z.label}</span>
                    <span className="text-xs text-muted-foreground">{z.offset}</span>
                    <PickerCheck on={value === z.id} />
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {browser && browser !== value ? (
        <p className="text-xs text-muted-foreground">
          This device is on {browser.replace(/_/g, " ")}.{" "}
          <button type="button" className="font-medium text-foreground underline-offset-4 hover:underline" onClick={() => onChange(browser)}>Use it</button>
        </p>
      ) : null}
    </div>
  );
}

function PasswordSection() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const tooShort = next.length > 0 && next.length < 10;
  const mismatch = confirm.length > 0 && confirm !== next;
  const change = useMutation({
    mutationFn: () => post("/profile/password", { current, password: next }),
    onSuccess: () => { toast.success("Password changed"); setCurrent(""); setNext(""); setConfirm(""); },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const ok = current.length > 0 && next.length >= 10 && next === confirm;
  return (
    <Section
      icon={<KeyRound />}
      tone="yellow"
      title="Password"
      description="Use at least 10 characters. A password manager makes this easy."
      footer={<Button size="sm" form="pw-form" type="submit" disabled={!ok || change.isPending}>{change.isPending ? <ButtonSpinner /> : <KeyRound />} Change password</Button>}
    >
      <form id="pw-form" className="grid gap-4 py-4 sm:grid-cols-3" onSubmit={(e) => { e.preventDefault(); if (ok) change.mutate(); }}>
        <input type="email" autoComplete="username" className="hidden" readOnly value="" />
        <div className="space-y-1.5">
          <Label htmlFor="pw-current">Current password</Label>
          <Input id="pw-current" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pw-new">New password</Label>
          <Input id="pw-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} aria-invalid={tooShort} />
          {tooShort ? <p className="text-xs text-destructive">At least 10 characters</p> : null}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pw-confirm">Repeat new password</Label>
          <Input id="pw-confirm" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-invalid={mismatch} />
          {mismatch ? <p className="text-xs text-destructive">Doesn&apos;t match</p> : null}
        </div>
      </form>
    </Section>
  );
}

type Factors = { factors: { id: string; status: string; friendlyName: string | null; createdAt: string }[]; currentLevel: string; nextLevel: string };

function TwoStepSection() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const factors = useQuery({ queryKey: sk.mfa, queryFn: ({ signal }) => get<Factors>("/auth/mfa", signal) });
  const verified = factors.data?.factors.filter((f) => f.status === "verified") ?? [];
  const [enroll, setEnroll] = useState<{ factorId: string; qrCode: string; secret: string } | null>(null);
  const [confirmOff, setConfirmOff] = useState<string | null>(null);
  const requireMfa = !!me?.workspace.require_mfa;
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: sk.mfa }), qc.invalidateQueries({ queryKey: qk.me })]);
  const start = useMutation({ mutationFn: () => post<{ factorId: string; qrCode: string; secret: string }>("/auth/mfa"), onSuccess: setEnroll, onError: (e) => toast.error(errorMessage(e)) });
  const disable = useMutation({
    mutationFn: (id: string) => del(`/auth/mfa/${id}`),
    onSuccess: () => toast.success("Two-step sign-in is off"),
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: refresh,
  });
  return (
    <section id="two-step" className="scroll-mt-16">
      <Section icon={<Smartphone />} tone="green" title="Two-step sign-in" description="After your password, enter a 6-digit code from an authenticator app such as 1Password, Google Authenticator or Authy.">
        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
          {factors.isLoading ? <Skeleton className="h-9 w-full" /> : verified.length ? (
            <>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg tint [--tint:var(--tone-green)]"><ShieldCheck className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">On</p>
                <p className="text-xs text-muted-foreground">Set up {new Date(verified[0]!.createdAt).toLocaleDateString()}{requireMfa ? " · required by your workspace" : ""}</p>
              </div>
              {!requireMfa ? <Button variant="outline" size="sm" onClick={() => setConfirmOff(verified[0]!.id)} disabled={disable.isPending}><ShieldOff /> Turn off</Button> : null}
            </>
          ) : (
            <>
              <span className="tint flex size-8 shrink-0 items-center justify-center rounded-lg border" style={{ "--tint": "var(--tone-yellow)" } as React.CSSProperties}><ShieldOff className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Off</p>
                <p className="text-xs text-muted-foreground">Protect your account even if your password leaks.</p>
              </div>
              <Button size="sm" onClick={() => start.mutate()} disabled={start.isPending}>{start.isPending ? <ButtonSpinner /> : <ShieldCheck />} Set up</Button>
            </>
          )}
        </div>
      </Section>
      <EnrollDialog data={enroll} onClose={() => setEnroll(null)} onDone={() => { setEnroll(null); void refresh(); }} />
      <AlertDialog open={!!confirmOff} onOpenChange={(o) => !o && setConfirmOff(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Turn off two-step sign-in?</AlertDialogTitle>
            <AlertDialogDescription>Your account will be protected by your password only.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it on</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmOff && disable.mutate(confirmOff)}>Turn off</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function EnrollDialog({ data, onClose, onDone }: { data: { factorId: string; qrCode: string; secret: string } | null; onClose: () => void; onDone: () => void }) {
  const [code, setCode] = useState("");
  const verify = useMutation({
    mutationFn: (c: string) => post("/auth/mfa/verify", { factorId: data!.factorId, code: c }),
    onSuccess: () => { toast.success("Two-step sign-in is on", { description: "You'll enter a code from your app when you sign in." }); setCode(""); onDone(); },
    onError: (e) => { toast.error(errorMessage(e)); setCode(""); },
  });
  return (
    <Dialog open={!!data} onOpenChange={(o) => { if (!o) { setCode(""); onClose(); } }}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Set up two-step sign-in</DialogTitle>
          <DialogDescription>Scan this code with your authenticator app, then enter the 6-digit code it shows.</DialogDescription>
        </DialogHeader>
        {data ? (
          <div className="space-y-4">
            <div className="mx-auto w-fit rounded-xl border bg-white p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={data.qrCode} alt="QR code for your authenticator app" className="size-44" />
            </div>
            <details className="text-center text-xs text-muted-foreground">
              <summary className="cursor-pointer">Can&apos;t scan? Enter this key instead</summary>
              <code className="mt-2 block rounded-md bg-muted px-2 py-1.5 font-mono text-2xs tracking-wider break-all text-foreground select-all">{data.secret}</code>
            </details>
            <div className="flex justify-center">
              <InputOTP maxLength={6} value={code} onChange={(v) => { setCode(v); if (v.length === 6) verify.mutate(v); }} disabled={verify.isPending} autoFocus>
                <InputOTPGroup>{Array.from({ length: 6 }).map((_, i) => <InputOTPSlot key={i} index={i} />)}</InputOTPGroup>
              </InputOTP>
            </div>
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={code.length !== 6 || verify.isPending} onClick={() => verify.mutate(code)}>{verify.isPending ? <ButtonSpinner /> : null} Turn on</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type Phone = { id: string; device_name: string; platform: "ios" | "android" | "other"; app_version: string | null; created_at: string; last_used_at: string; current: boolean };
const phonesKey = ["profile", "devices"] as const;
const PLATFORM: Record<Phone["platform"], string> = { ios: "iPhone or iPad", android: "Android", other: "Phone" };

/** Phones signed in with the Workloop app, each with Remove. */
function PhonesSection() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: phonesKey, queryFn: ({ signal }) => get<{ devices: Phone[] }>("/profile/devices", signal) });
  const [confirm, setConfirm] = useState<Phone | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => del(`/profile/devices/${id}`),
    onMutate: (id) => setRemoving(id),
    onSuccess: () => toast.success("Phone removed. It's signed out now."),
    onError: (e) => toast.error(errorText(e, "Couldn't remove the phone")),
    onSettled: () => { setRemoving(null); void qc.invalidateQueries({ queryKey: phonesKey }); },
  });
  const phones = q.data?.devices ?? [];
  // The phone app isn't out yet: show this only to people who have signed in on a phone.
  if (q.isPending || phones.length === 0) return null;
  return (
    <Section icon={<Smartphone />} tone="cyan" title="Signed-in phones" description="Phones where you're signed in to the Workloop app. Remove one you no longer use, or one that was lost.">
      {q.isPending ? (
        <Skeleton className="my-4 h-14 rounded-lg" />
      ) : (
        <ul className="divide-y" aria-label="Signed-in phones">
          {phones.map((p) => (
            <li key={p.id} className={cn("flex items-center gap-3 py-3", removing === p.id && "opacity-60")}>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><Smartphone className="size-4" /></span>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 truncate text-ui font-medium">
                  {p.device_name}
                  {p.current ? <Badge variant="outline" className="h-4 px-1.5 text-3xs font-normal">This phone</Badge> : null}
                </p>
                <p className="text-xs text-muted-foreground sm:truncate">
                  {PLATFORM[p.platform] ?? "Phone"}{p.app_version ? ` · app ${p.app_version}` : ""} · signed in {relativeTime(p.created_at)} · last used {relativeTime(p.last_used_at)}
                </p>
              </div>
              <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={removing === p.id} onClick={() => setConfirm(p)} aria-label={`Remove ${p.device_name}`}>
                {removing === p.id ? <ButtonSpinner /> : <Trash2 />} Remove
              </Button>
            </li>
          ))}
          {!phones.length ? <li className="py-4 text-ui text-muted-foreground">No phones yet. Sign in to the Workloop app on your phone and it shows up here.</li> : null}
        </ul>
      )}
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {confirm?.device_name}?</AlertDialogTitle>
            <AlertDialogDescription>The Workloop app on this phone is signed out right away. You can sign in on it again later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirm && remove.mutate(confirm.id)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}

function SessionsSection() {
  const [confirm, setConfirm] = useState(false);
  const signOutAll = useMutation({
    mutationFn: () => post("/profile/sign-out-all"),
    meta: { toast: { loading: "Signing out everywhere…", success: "Signed out everywhere", error: "Couldn't sign out everywhere" } },
    onSettled: async () => {
      await clearCache().catch(() => {});
      announceAccount("signed-out");
      // Full reload on purpose: drops every in-memory cache of the signed-out session.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/sign-in";
    },
  });
  return (
    <Section icon={<LogOut />} tone="orange" title="Sessions" description="Signed in on a shared or lost device? Sign out everywhere at once.">
      <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><MonitorSmartphone className="size-4" /></span>
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">This signs you out on every browser and phone, including this one.</p>
        <Button variant="outline" size="sm" onClick={() => setConfirm(true)} disabled={signOutAll.isPending}>{signOutAll.isPending ? <ButtonSpinner /> : <LogOut />} Sign out everywhere</Button>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out everywhere?</AlertDialogTitle>
            <AlertDialogDescription>You&apos;ll need your password{" "}(and your two-step code, if it&apos;s on) to sign in again on each device.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => signOutAll.mutate()}>Sign out everywhere</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}
