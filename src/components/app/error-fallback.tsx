"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { trackUsage } from "@/lib/client/usage";

/** Shared fallback for route error boundaries (WL-77). Never shows the raw error. */
export function ErrorFallback({ error, retry, title = "Something went wrong" }: { error: Error & { digest?: string }; retry: () => void; title?: string }) {
  useEffect(() => {
    console.error(error);
    trackUsage("error_screen_shown");
  }, [error]);
  return (
    <main className="mx-auto flex min-h-[50vh] w-full max-w-md flex-col items-center justify-center gap-4 px-4 py-16 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="text-sm text-muted-foreground">This page hit an unexpected problem. Your work is saved on the server — try again, or head back home.</p>
      {error.digest ? <p className="text-xs text-muted-foreground">Reference: {error.digest}</p> : null}
      <div className="flex gap-2">
        <Button onClick={() => retry()}>Try again</Button>
        <Button asChild variant="outline">
          <Link href="/">Go home</Link>
        </Button>
      </div>
    </main>
  );
}
