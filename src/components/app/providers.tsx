"use client";

import { ThemeProvider, useTheme } from "next-themes";
import { useEffect, type ReactNode } from "react";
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

/** Browser bar colour for the theme actually shown, not the device's setting (WL-149). */
export const THEME_COLOR = { light: "#f4f4f5", dark: "#09090b" } as const;

function ThemeColor() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const color = resolvedTheme === "dark" ? THEME_COLOR.dark : THEME_COLOR.light;
    const [first, ...rest] = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    for (const extra of rest) extra.remove();
    const meta = first ?? document.head.appendChild(Object.assign(document.createElement("meta"), { name: "theme-color" }));
    meta.removeAttribute("media");
    meta.content = color;
  }, [resolvedTheme]);
  return null;
}

/**
 * Light is the default for everyone new (WL-149). Dark, or System to follow the device,
 * applies only once someone picks it in the theme menu; the choice is remembered.
 */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="light" enableSystem disableTransitionOnChange>
      <ThemeColor />
      <QueryProvider>
        <TooltipProvider delayDuration={250}>
          {children}
          <Toaster position="bottom-right" richColors closeButton offset={{ bottom: 76, right: 24 }} mobileOffset={{ bottom: 68 }} />
        </TooltipProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
