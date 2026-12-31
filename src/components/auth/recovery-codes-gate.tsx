"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LifeBuoy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { announceAccount } from "@/lib/client/account-sync";
import { post } from "@/lib/client/api";
import { clearCache } from "@/lib/client/query";
import { qk } from "@/lib/client/hooks";
import type { Me } from "@/lib/client/types";
import { RecoveryCodesSave } from "./recovery-codes-save";

/** Show the gate only when the server says 0 codes are left (null or missing means unknown: never block). */
export function needsRecoveryCodes(me: Me | undefined): boolean {
  return !!me && me.user.recoveryCodesLeft === 0 && !me.user.viaLink;
}

/**
 * Required before using Workloop (WL-74): people without recovery codes (accounts
 * made before 0.4.1, or all codes used) make and save a set. Asks for the password
 * first, because the session may be old. Signing out is the only other way out.
 */
async function signOut() {
  try {
    await post("/auth/sign-out");
  } finally {
    await clearCache().catch(() => {});
    announceAccount("signed-out");
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload so no signed-in cache or state survives sign-out (WL-79)
    window.location.href = "/sign-in";
  }
}

export function RecoveryCodesGate() {
  const qc = useQueryClient();
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const make = useMutation({
    mutationFn: () => post<{ codes: string[] }>("/profile/recovery-codes", { password }),
    onSuccess: (r) => {
      setCodes(r.codes);
      setPassword("");
    },
  });
  const done = () => {
    qc.setQueryData<Me>(qk.me, (m) => (m ? { ...m, user: { ...m.user, recoveryCodesLeft: codes?.length ?? 10 } } : m));
    void qc.invalidateQueries({ queryKey: qk.me });
  };

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/30 p-4">
      <Card className="w-full max-w-md shadow-sm">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <LifeBuoy className="size-5" /> Save your recovery codes
          </CardTitle>
          <CardDescription>
            {codes
              ? "Save these codes before you continue."
              : "Before you continue, make recovery codes. If you ever forget your password, a code lets you set a new one, with no email or admin needed."}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {codes ? (
            <RecoveryCodesSave codes={codes} onDone={done} doneLabel="Continue to Workloop" />
          ) : (
            <form
              className="grid gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (password) make.mutate();
              }}
            >
              {make.error ? (
                <Alert variant="destructive">
                  <AlertDescription>{(make.error as Error).message}</AlertDescription>
                </Alert>
              ) : null}
              <input type="email" autoComplete="username" className="hidden" readOnly value="" />
              <div className="grid gap-1.5">
                <Label htmlFor="gate-password">Your password</Label>
                <Input
                  id="gate-password"
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoFocus
                />
              </div>
              <Button type="submit" className="w-full" disabled={!password || make.isPending}>
                {make.isPending ? <Loader2 className="animate-spin" /> : null} Make recovery codes
              </Button>
            </form>
          )}
          <p className="text-center text-xs text-muted-foreground">
            <button type="button" className="underline underline-offset-4" onClick={() => void signOut()}>
              Sign out
            </button>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
