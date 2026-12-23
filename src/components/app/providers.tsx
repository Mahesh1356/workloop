"use client";

import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { QueryProvider } from "@/lib/client/query";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";

// A cancelled request (leaving a page, a newer search, React's double mount in development)
// rejects with AbortError. That is expected, not a bug, so don't report it as an error.
if (typeof window !== "undefined" && !(window as { __wlAbortGuard?: boolean }).__wlAbortGuard) {
  (window as { __wlAbortGuard?: boolean }).__wlAbortGuard = true;
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason as { name?: string } | undefined;
    if (r && r.name === "AbortError") e.preventDefault();
  });
}

export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      <QueryProvider>
        <TooltipProvider delayDuration={250}>
          {children}
          <Toaster position="bottom-right" richColors closeButton />
        </TooltipProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
