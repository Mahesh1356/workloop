"use client";

import { announceAccount, prepareForNewAccount } from "@/lib/client/account-sync";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { post } from "@/lib/client/api";
import { safeNext } from "@/lib/client/safe-next";
import type { Me } from "@/lib/client/types";

function SignInForm() {
  const router = useRouter();
  const sp = useSearchParams();
  const next = safeNext(sp.get("next"));
  const twoStep = `/sign-in/two-step?next=${encodeURIComponent(next)}`;
  const [checkingSession, setCheckingSession] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function checkSession() {
      try {
        // Ask the server instead of using the cached app shell from an earlier session.
        const response = await fetch("/api/v1/me", { cache: "no-store", signal: controller.signal });
        if (response.ok) {
          const me = (await response.json()) as Me;
          if (controller.signal.aborted) return;
          const needsTwoStep = me.user.aal !== "aal2" && (me.user.hasMfa || me.workspace?.require_mfa);
          router.replace(needsTwoStep ? twoStep : next);
          return;
        }
      } catch {
        // Allow sign-in when the session check is unavailable.
      }
      if (!controller.signal.aborted) setCheckingSession(false);
    }
    void checkSession();
    return () => controller.abort();
  }, [next, router, twoStep]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await prepareForNewAccount();
      const r = await post<{ mfaRequired: boolean }>("/auth/sign-in", { email, password });
      if (r.mfaRequired) {
        router.replace(twoStep);
        return;
      }
      announceAccount("signed-in");
      // A full load, so nothing the previous person had cached in this tab's memory carries over.
      window.location.replace(next);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  if (checkingSession) {
    return <div role="status" aria-label="Checking sign-in" className="flex justify-center"><Loader2 aria-hidden="true" className="animate-spin text-muted-foreground" /></div>;
  }

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Sign in</CardTitle>
        <CardDescription>Welcome back. Enter your work email and password.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? <Loader2 className="animate-spin" /> : null} Sign in
          </Button>
          <p className="text-center text-xs text-muted-foreground"><Link href="/forgot-password" className="underline underline-offset-4 hover:text-foreground">Forgot password?</Link></p>
        </form>
      </CardContent>
    </Card>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
