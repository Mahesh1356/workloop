"use client";

import { announceAccount, prepareForNewAccount } from "@/lib/client/account-sync";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, CircleAlert, Eye, EyeOff, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RecoveryCodesSave } from "@/components/auth/recovery-codes-save";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { post } from "@/lib/client/api";

type Status = { configured: boolean; missing: string[]; database?: boolean; databaseError?: string; hasOwner: boolean };

function PrivateInput({ fieldName, ...props }: Omit<React.ComponentProps<typeof Input>, "type"> & { fieldName: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className="pr-12" />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute inset-e-1 top-1/2 -translate-y-1/2 text-muted-foreground"
        aria-label={`${visible ? "Hide" : "Show"} ${fieldName}`}
        aria-controls={props.id}
        onClick={() => setVisible((value) => !value)}
      >
        {visible ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </Button>
    </div>
  );
}

export default function SetupPage() {
  const router = useRouter();
  const [status, setStatus] = useState<Status | null>(null);
  const [form, setForm] = useState({ displayName: "", email: "", password: "", secret: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/v1/setup/status").then((r) => r.json()).then((s: Status) => {
      if (s.hasOwner) router.replace("/my-work");
      else setStatus(s);
    });
  }, [router]);

  const [codes, setCodes] = useState<string[] | null>(null);
  const goOn = () => {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload so the new owner session and caches start clean (WL-79)
    window.location.href = "/onboarding";
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await prepareForNewAccount();
      const r = await post<{ recoveryCodes?: string[] | null }>("/setup/owner", form);
      announceAccount("signed-in");
      if (r.recoveryCodes?.length) {
        setCodes(r.recoveryCodes);
        setBusy(false);
        return;
      }
      goOn();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  if (codes) {
    return (
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-xl">Save your recovery codes</CardTitle>
          <CardDescription>You&apos;re the owner, so nobody else can reset your password. Save these codes before you continue.</CardDescription>
        </CardHeader>
        <CardContent>
          <RecoveryCodesSave codes={codes} onDone={goOn} doneLabel="Continue to setup" />
        </CardContent>
      </Card>
    );
  }

  if (!status) return <div className="flex justify-center"><Loader2 className="animate-spin text-muted-foreground" /></div>;

  const checks = [
    { ok: status.configured, label: "Environment variables", detail: status.missing.join(", ") },
    { ok: !!status.database, label: "Database and migrations", detail: status.databaseError },
  ];
  const ready = checks.every((c) => c.ok);

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Set up Workloop</CardTitle>
        <CardDescription>Create the owner account for your company workspace.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-5">
        <ul className="grid gap-2 text-sm">
          {checks.map((c) => (
            <li key={c.label} className="flex items-start gap-2">
              {c.ok ? <CheckCircle2 className="mt-0.5 size-4 text-success" /> : <CircleAlert className="mt-0.5 size-4 text-destructive" />}
              <span>
                {c.label}
                {!c.ok && c.detail ? <span className="block text-xs text-muted-foreground">Missing: {c.detail}</span> : null}
              </span>
            </li>
          ))}
        </ul>
        {!ready ? (
          <Alert>
            <AlertTitle>Finish the deploy first</AlertTitle>
            <AlertDescription>Add the missing values in your Vercel project&apos;s environment variables, then redeploy. The setup guide in the repo explains each one.</AlertDescription>
          </Alert>
        ) : (
          <form onSubmit={submit} className="grid gap-4">
            {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
            <div className="grid gap-2">
              <Label htmlFor="name">Your name</Label>
              <Input id="name" required value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="email">Work email</Label>
              <Input id="email" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="password">Password</Label>
              <PrivateInput id="password" fieldName="password" required minLength={10} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              <p className="text-xs text-muted-foreground">At least 10 characters.</p>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="secret">WORKLOOP_SECRET</Label>
              <PrivateInput id="secret" fieldName="WORKLOOP_SECRET" required autoComplete="off" value={form.secret} onChange={(e) => setForm({ ...form, secret: e.target.value })} />
              <p className="text-xs text-muted-foreground">The secret you saved during deploy. It proves you own this deployment.</p>
            </div>
            <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : null} Create owner account</Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
