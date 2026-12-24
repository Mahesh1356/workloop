"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, Eye, Laptop, Loader2, PencilLine, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiClientError, get, post, qs } from "@/lib/client/api";
import { prepareForNewAccount } from "@/lib/client/account-sync";

type Scope = "read" | "write" | "delete";
type Check = {
  error_redirect?: string;
  app: { name: string; redirect_host: string; local: boolean; client_host: string | null };
  requested: Scope[];
  signed_in: boolean;
  needs_two_step: boolean;
  user: { email: string; name: string } | null;
  workspace: string | null;
  access: { enabled: boolean; allowed: boolean; read_only: boolean } | null;
};

const KEYS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "scope", "state", "resource"] as const;

const SCOPES: { id: Scope; label: string; text: string; icon: typeof Eye }[] = [
  { id: "read", label: "Read", text: "See projects, tickets, docs and people you can see", icon: Eye },
  { id: "write", label: "Write", text: "Create and change tickets, docs, sprints and comments as you", icon: PencilLine },
  { id: "delete", label: "Delete", text: "Move things to the trash and remove members, labels and fields", icon: Trash2 },
];

/** "Sign in with Workloop" for AI apps: the person reviews what the app may do, then allows or cancels. */
function Consent() {
  const sp = useSearchParams();
  const params = useMemo(() => Object.fromEntries(KEYS.map((k) => [k, sp.get(k) ?? undefined])) as Record<(typeof KEYS)[number], string | undefined>, [sp]);
  const here = `/oauth/authorize${qs(params)}`;
  const check = useQuery({
    queryKey: ["oauth-authorize", here],
    queryFn: () => get<Check>(`/oauth/authorize${qs(params)}`),
    retry: false,
    meta: { persist: false },
  });
  const [picked, setPicked] = useState<Set<Scope> | null>(null);
  const [busy, setBusy] = useState<"allow" | "deny" | "switch" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const data = check.data;

  useEffect(() => {
    if (!data) return;
    if (data.error_redirect) window.location.replace(data.error_redirect);
    else if (!data.signed_in) window.location.replace(`/sign-in?next=${encodeURIComponent(here)}`);
    else if (data.needs_two_step) window.location.replace(`/sign-in/two-step?next=${encodeURIComponent(here)}`);
  }, [data, here]);
  // Delete starts unticked even when the app asks for it: people opt in to it.
  const chosen = picked ?? (data ? new Set(data.requested.filter((s) => s !== "delete")) : null);

  const decide = async (decision: "allow" | "deny") => {
    setBusy(decision);
    setError(null);
    try {
      const r = await post<{ redirect: string }>("/oauth/authorize", { ...params, decision, scopes: [...(chosen ?? ["read"])] });
      window.location.assign(r.redirect);
    } catch (e) {
      if (e instanceof ApiClientError && e.code === "mfa_required") {
        window.location.replace(`/sign-in/two-step?next=${encodeURIComponent(here)}`);
        return;
      }
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const switchAccount = async () => {
    setBusy("switch");
    await prepareForNewAccount().catch(() => {});
    await post("/auth/sign-out").catch(() => {});
    // A full load, so nothing of the signed-out person stays in memory.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/sign-in?next=${encodeURIComponent(here)}`);
  };

  if (check.isError) {
    return (
      <Card className="shadow-sm">
        <CardHeader>
          <CardTitle className="text-xl">Can&apos;t connect this app</CardTitle>
          <CardDescription>{(check.error as Error).message}</CardDescription>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">Go back to the app and try connecting Workloop again. If it keeps happening, remove Workloop there and add it again.</CardContent>
      </Card>
    );
  }
  if (!data || !data.signed_in || data.error_redirect || data.needs_two_step || !chosen) {
    return (
      <Card className="shadow-sm" aria-busy="true">
        <CardHeader>
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </CardContent>
      </Card>
    );
  }

  const blocked = !data.access?.allowed;
  const readOnly = !!data.access?.read_only;
  return (
    <Card className="shadow-sm" data-testid="oauth-consent">
      <CardHeader>
        <div className="mb-1 flex items-center gap-2 text-muted-foreground">
          <span className="flex size-9 items-center justify-center rounded-lg border bg-background text-sm font-semibold text-foreground" aria-hidden>
            {data.app.name.slice(0, 1).toUpperCase()}
          </span>
          <ArrowLeftRight className="size-4" aria-hidden />
          <ShieldCheck className="size-5" aria-hidden />
        </div>
        <CardTitle className="text-xl">Connect {data.app.name} to Workloop</CardTitle>
        <CardDescription>
          {data.app.name} wants to work in {data.workspace ? <strong className="font-medium text-foreground">{data.workspace}</strong> : "this workspace"} as you. It sees only what you can see, and every change shows in history under your name.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        {blocked ? (
          <Alert>
            <AlertDescription>The AI connection is turned off for you in this workspace. Ask a workspace admin to turn it on in Settings › AI connection.</AlertDescription>
          </Alert>
        ) : (
          <fieldset className="grid gap-2">
            <legend className="mb-2 text-[13px] font-medium">What {data.app.name} may do</legend>
            {SCOPES.map((s) => {
              const on = s.id === "read" || chosen.has(s.id);
              const disabled = s.id === "read" || readOnly;
              return (
                <label key={s.id} htmlFor={`scope-${s.id}`} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[:disabled]:cursor-default has-[:disabled]:opacity-80">
                  <Checkbox
                    id={`scope-${s.id}`}
                    checked={on && !(readOnly && s.id !== "read")}
                    disabled={disabled}
                    onCheckedChange={(v) => {
                      const next = new Set(chosen);
                      if (v) next.add(s.id);
                      else next.delete(s.id);
                      setPicked(next);
                    }}
                    className="mt-0.5"
                  />
                  <s.icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="grid gap-0.5">
                    <span className="text-sm font-medium">
                      {s.label}
                      {s.id === "read" ? <span className="ml-1.5 text-xs font-normal text-muted-foreground">always on</span> : null}
                    </span>
                    <span className="text-[13px] text-muted-foreground">{s.text}</span>
                  </span>
                </label>
              );
            })}
            {readOnly ? <p className="text-[13px] text-muted-foreground">An admin made the AI connection read-only, so apps can only read for now.</p> : null}
          </fieldset>
        )}
        <div className="rounded-lg bg-muted/50 p-3 text-[13px] text-muted-foreground">
          {data.app.local ? (
            <p className="flex items-start gap-2">
              <Laptop className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span>
                This app runs on your own computer and returns to <strong className="font-medium text-foreground">{data.app.redirect_host}</strong>. Only allow it if you just started connecting Workloop from an app you trust.
              </span>
            </p>
          ) : (
            <p>
              After you choose, you&apos;ll go back to <strong className="font-medium text-foreground">{data.app.redirect_host}</strong>
              {data.app.client_host && data.app.client_host !== data.app.redirect_host ? <> (app details from {data.app.client_host})</> : null}. Make sure that&apos;s the app you&apos;re connecting.
            </p>
          )}
          <p className="mt-2">Remove it any time in Settings › Profile › Connected apps.</p>
        </div>
      </CardContent>
      <CardFooter className="flex-col items-stretch gap-3">
        <div className="flex gap-2">
          <Button variant="outline" className="flex-1" disabled={!!busy} onClick={() => decide("deny")}>
            {busy === "deny" ? <Loader2 className="animate-spin" /> : null}
            Cancel
          </Button>
          <Button className="flex-1" disabled={!!busy || blocked} onClick={() => decide("allow")}>
            {busy === "allow" ? <Loader2 className="animate-spin" /> : null}
            Allow
          </Button>
        </div>
        <p className="text-center text-xs text-muted-foreground">
          Signed in as {data.user?.email}.{" "}
          <button type="button" className="underline underline-offset-2 hover:text-foreground" onClick={switchAccount} disabled={!!busy}>
            Use another account
          </button>
        </p>
      </CardFooter>
    </Card>
  );
}

export default function AuthorizePage() {
  return (
    <Suspense>
      <Consent />
    </Suspense>
  );
}
