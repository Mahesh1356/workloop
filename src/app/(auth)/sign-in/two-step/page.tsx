"use client";

import { announceAccount } from "@/lib/client/account-sync";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { get, post } from "@/lib/client/api";
import { safeNext } from "@/lib/client/safe-next";

type Factors = { factors: { id: string; status: string }[]; currentLevel: string; nextLevel: string };
type Enroll = { factorId: string; qrCode: string; secret: string };

function TwoStep() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const factors = useQuery({ queryKey: ["mfa-factors"], queryFn: () => get<Factors>("/auth/mfa"), meta: { persist: false } });
  const [enroll, setEnroll] = useState<Enroll | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const verified = factors.data?.factors.find((f) => f.status === "verified");

  useEffect(() => {
    if (factors.data && !verified && !enroll) {
      post<Enroll>("/auth/mfa").then(setEnroll).catch((e) => setError((e as Error).message));
    }
  }, [factors.data, verified, enroll]);

  const submit = async (value = code) => {
    const factorId = verified?.id ?? enroll?.factorId;
    if (!factorId || value.length !== 6) return;
    setBusy(true);
    setError(null);
    try {
      await post("/auth/mfa/verify", { factorId, code: value });
      announceAccount("signed-in");
      window.location.href = next;
    } catch (e) {
      setError((e as Error).message);
      setCode("");
      setBusy(false);
    }
  };

  return (
    <Card className="shadow-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl"><ShieldCheck className="size-5 text-primary" /> Two-step sign-in</CardTitle>
        <CardDescription>
          {verified ? "Enter the 6-digit code from your authenticator app." : "Your workspace requires two-step sign-in. Scan this code with an authenticator app, then enter the 6-digit code."}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {error ? <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert> : null}
        {!verified && enroll ? (
          <div className="grid justify-items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enroll.qrCode} alt="QR code for your authenticator app" className="size-44 rounded-md border bg-white p-2" />
            <code className="rounded bg-muted px-2 py-1 text-xs break-all">{enroll.secret}</code>
          </div>
        ) : null}
        <div className="flex justify-center">
          <InputOTP maxLength={6} value={code} onChange={(v) => { setCode(v); if (v.length === 6) void submit(v); }} autoFocus>
            <InputOTPGroup>
              {Array.from({ length: 6 }).map((_, i) => <InputOTPSlot key={i} index={i} />)}
            </InputOTPGroup>
          </InputOTP>
        </div>
        <Button onClick={() => submit()} disabled={busy || code.length !== 6}>
          {busy ? <Loader2 className="animate-spin" /> : null} Verify
        </Button>
        <Button variant="ghost" size="sm" onClick={async () => { await post("/auth/sign-out").catch(() => {}); announceAccount("signed-out"); router.replace("/sign-in"); }}>
          Use a different account
        </Button>
      </CardContent>
    </Card>
  );
}

export default function TwoStepPage() {
  return (
    <Suspense>
      <TwoStep />
    </Suspense>
  );
}
