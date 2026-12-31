"use client";

import { announceAccount, prepareForNewAccount } from "@/lib/client/account-sync";
import Link from "next/link";
import { Suspense, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RecoveryCodesSave } from "@/components/auth/recovery-codes-save";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, get, post } from "@/lib/client/api";

type Check = { workspace: string; role: "admin" | "member" | "guest"; email: string | null };

const ROLE_TEXT = { admin: "an admin", member: "a member", guest: "a guest" } as const;

export default function AcceptInvitePage() {
  return (
    <Suspense fallback={<InviteSkeleton />}>
      <AcceptInvite />
    </Suspense>
  );
}

function InviteSkeleton() {
  return (
    <Card className="shadow-sm">
      <CardHeader><Skeleton className="h-6 w-48" /><Skeleton className="h-4 w-64" /></CardHeader>
      <CardContent className="space-y-3"><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /><Skeleton className="h-9 w-full" /></CardContent>
    </Card>
  );
}

function AcceptInvite() {
  const params = useParams<{ token: string }>();
  const token = decodeURIComponent(params.token ?? "");
  const check = useQuery({
    queryKey: ["invite-check", token],
    queryFn: ({ signal }) => get<Check>(`/invites/check?token=${encodeURIComponent(token)}`, signal),
    retry: false,
    staleTime: Infinity,
  });

  if (check.isLoading) return <InviteSkeleton />;
  if (check.error || !check.data) {
    const msg = check.error instanceof ApiClientError ? check.error.message : "We couldn't open this invite.";
    return (
      <Card className="shadow-sm">
        <CardHeader>
          <span className="mb-1 flex size-8 items-center justify-center rounded-lg tint [--tint:var(--tone-red)]"><AlertCircle className="size-4" /></span>
          <CardTitle className="text-xl">This invite can&apos;t be used</CardTitle>
          <CardDescription>{msg}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="w-full"><Link href="/sign-in">Go to sign in</Link></Button>
        </CardContent>
      </Card>
    );
  }
  return <AcceptForm token={token} invite={check.data} />;
}

function AcceptForm({ token, invite }: { token: string; invite: Check }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState(invite.email ?? "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<{ message: string; signIn?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const [codes, setCodes] = useState<{ list: string[]; signedIn: boolean } | null>(null);
  const goOn = (signedIn: boolean) => {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload so every tab and cache starts as the new account (WL-79)
    if (signedIn) window.location.assign("/my-work");
    else router.replace("/sign-in");
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await prepareForNewAccount();
      const r = await post<{ signedIn: boolean; recoveryCodes?: string[] | null }>("/invites/accept", { token, displayName: name, email, password });
      // Other open tabs were signed in as someone else: they reload as the new person.
      if (r.signedIn) announceAccount("signed-in");
      if (r.recoveryCodes?.length) {
        setCodes({ list: r.recoveryCodes, signedIn: r.signedIn });
        setBusy(false);
        return;
      }
      goOn(r.signedIn);
    } catch (err) {
      const conflict = err instanceof ApiClientError && err.code === "conflict";
      setError({ message: (err as Error).message, signIn: conflict });
      setBusy(false);
    }
  };

  if (codes) {
    return (
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-xl">Save your recovery codes</CardTitle>
          <CardDescription>If you ever forget your password, a code lets you set a new one. Save them before you continue.</CardDescription>
        </CardHeader>
        <CardContent>
          <RecoveryCodesSave codes={codes.list} onDone={() => goOn(codes.signedIn)} doneLabel={codes.signedIn ? "Continue to Workloop" : "Continue to sign in"} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="text-xl">Join {invite.workspace}</CardTitle>
        <CardDescription>You&apos;ve been invited as {ROLE_TEXT[invite.role]}. Create your account to get started.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="grid gap-4">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>
                {error.message}
                {error.signIn ? <> <Link href="/sign-in" className="font-medium underline">Sign in</Link></> : null}
              </AlertDescription>
            </Alert>
          ) : null}
          <div className="grid gap-2">
            <Label htmlFor="name">Your name</Label>
            <Input id="name" autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="email">Work email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} readOnly={!!invite.email} className={invite.email ? "bg-muted/50" : undefined} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="password">Choose a password</Label>
            <Input id="password" type="password" autoComplete="new-password" required minLength={10} value={password} onChange={(e) => setPassword(e.target.value)} />
            <p className="text-xs text-muted-foreground">At least 10 characters.</p>
          </div>
          <Button type="submit" disabled={busy || !name.trim() || password.length < 10} className="w-full">
            {busy ? <Loader2 className="animate-spin" /> : null} Create account and join
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Already have an account? <Link href="/sign-in" className="font-medium text-foreground underline-offset-2 hover:underline">Sign in</Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
