"use client";

import Link from "next/link";
import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { AlertCircle, MailX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";

/**
 * Opened from the link at the bottom of a Workloop email. Asks before turning emails
 * off, so link checkers that open every link in an email don't unsubscribe anyone.
 */
export default function UnsubscribePage() {
  return (
    <Suspense>
      <Unsubscribe />
    </Suspense>
  );
}

function Unsubscribe() {
  const sp = useSearchParams();
  const u = sp.get("u") ?? "";
  const t = sp.get("t") ?? "";
  const [state, setState] = useState<"ask" | "busy" | "done" | "error">("ask");
  const [message, setMessage] = useState("");

  const go = async () => {
    setState("busy");
    try {
      const res = await fetch(`/api/v1/email/unsubscribe?u=${encodeURIComponent(u)}&t=${encodeURIComponent(t)}`, { method: "POST" });
      if (res.ok) return setState("done");
      const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
      setMessage(body?.error?.message ?? "Couldn't unsubscribe. Try again.");
      setState("error");
    } catch {
      setMessage("Couldn't reach Workloop. Check your connection and try again.");
      setState("error");
    }
  };

  if (!u || !t) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>This link is incomplete</CardTitle>
          <CardDescription>Open the unsubscribe link from a Workloop email again, or change your email settings after signing in.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="w-full">
            <Link href="/settings/notifications">Open notification settings</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (state === "done") {
    return (
      <Card>
        <CardHeader>
          <span className="mb-1 flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <MailX className="size-4.5" />
          </span>
          <CardTitle>You&apos;re unsubscribed</CardTitle>
          <CardDescription>
            You won&apos;t get emails from Workloop. Notifications still show in the app. You can turn emails back on any time in Settings → Notifications.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline" className="w-full">
            <Link href="/settings/notifications">Open notification settings</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Stop Workloop emails?</CardTitle>
        <CardDescription>You&apos;ll stop getting notification emails. Notifications still show in the app, and you can turn emails back on in Settings → Notifications.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {state === "error" ? (
          <Alert variant="destructive">
            <AlertCircle />
            <AlertDescription>{message}</AlertDescription>
          </Alert>
        ) : null}
        <Button onClick={go} disabled={state === "busy"} className="w-full">
          {state === "busy" ? <ButtonSpinner /> : null} Unsubscribe
        </Button>
        <Button asChild variant="ghost" className="w-full">
          <Link href="/settings/notifications">Choose which emails I get instead</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
