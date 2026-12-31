"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, LifeBuoy, Loader2, UserCog, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { post } from "@/lib/client/api";

/** Step-by-step guide for whoever installed Workloop, when nothing else works. */
const RESET_GUIDE = "https://workloop.seozial.com/docs/reset-password";

/**
 * Forgot password (WL-74): set a new password with a recovery code, or find
 * out who can help. Public page, no session needed.
 */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ codesLeft: number } | null>(null);
  const tooShort = password.length > 0 && password.length < 10;
  const mismatch = confirm.length > 0 && confirm !== password;
  const ok = email && code && password.length >= 10 && password === confirm;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ codesLeft: number }>("/auth/recover", { email, code, password });
      setDone({ codesLeft: r.codesLeft });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <CheckCircle2 className="size-5 text-emerald-600" /> Password changed
          </CardTitle>
          <CardDescription>You were signed out everywhere else. Sign in with your new password.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            {done.codesLeft > 0 ? `You have ${done.codesLeft} recovery code${done.codesLeft === 1 ? "" : "s"} left.` : "That was your last recovery code."}{" "}
            After signing in, you can make new codes in Settings › Profile › Recovery codes.
          </p>
          <Button asChild className="w-full">
            <Link href="/sign-in">Sign in</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Forgot password</CardTitle>
        <CardDescription>Choose the way that works for you.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-6">
        <section aria-labelledby="fp-code" className="grid gap-3">
          <h2 id="fp-code" className="flex items-center gap-2 text-sm font-semibold">
            <LifeBuoy className="size-4" /> Use a recovery code
          </h2>
          <p className="text-xs text-muted-foreground">If you saved recovery codes (Settings › Profile › Recovery codes), use one to set a new password.</p>
          <form onSubmit={submit} className="grid gap-3">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <div className="grid gap-1.5">
              <Label htmlFor="fp-email">Email</Label>
              <Input id="fp-email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fp-code-input">Recovery code</Label>
              <Input
                id="fp-code-input"
                autoComplete="one-time-code"
                spellCheck={false}
                placeholder="XXXXX-XXXXX"
                required
                className="font-mono uppercase tracking-wider"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fp-new">New password</Label>
              <Input
                id="fp-new"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={tooShort}
              />
              {tooShort ? <p className="text-xs text-destructive">At least 10 characters</p> : null}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="fp-confirm">Repeat new password</Label>
              <Input
                id="fp-confirm"
                type="password"
                autoComplete="new-password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                aria-invalid={mismatch}
              />
              {mismatch ? <p className="text-xs text-destructive">Doesn&apos;t match</p> : null}
            </div>
            <Button type="submit" disabled={!ok || busy} className="w-full">
              {busy ? <Loader2 className="animate-spin" /> : null} Set new password
            </Button>
          </form>
        </section>

        <section aria-labelledby="fp-admin" className="grid gap-1.5 border-t pt-4">
          <h2 id="fp-admin" className="flex items-center gap-2 text-sm font-semibold">
            <UserCog className="size-4" /> No recovery code?
          </h2>
          <p className="text-xs text-muted-foreground">Ask a workspace admin for help.</p>
        </section>

        <section aria-labelledby="fp-tech" className="grid gap-1.5 border-t pt-4">
          <h2 id="fp-tech" className="flex items-center gap-2 text-sm font-semibold">
            <Wrench className="size-4" /> Locked out as the only admin?
          </h2>
          <p className="text-xs text-muted-foreground">
            Whoever set up Workloop can reset a password in Supabase.{" "}
            <a href={RESET_GUIDE} target="_blank" rel="noreferrer" className="font-medium text-foreground underline underline-offset-4">
              Step-by-step guide
            </a>
          </p>
        </section>

        <p className="text-center text-xs text-muted-foreground">
          <Link href="/sign-in" className="underline underline-offset-4">
            Back to sign in
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
