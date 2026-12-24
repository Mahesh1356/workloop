"use client";

import { useEffect } from "react";
import { LinkIcon } from "lucide-react";
import { toApp } from "@/components/docs/app-bridge";

/** Where an expired or used one-time link from the phone app lands. */
export default function AppLinkExpired() {
  useEffect(() => {
    toApp({ type: "error", message: "This link has expired. Go back and open the page again." });
  }, []);
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground"><LinkIcon className="size-5" /></span>
      <h1 className="text-lg font-semibold">This link has expired</h1>
      <p className="max-w-xs text-sm text-muted-foreground">Go back to the Workloop app and open the page again.</p>
    </div>
  );
}
