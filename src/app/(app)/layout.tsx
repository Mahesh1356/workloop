import { Suspense } from "react";
import { AppShell, AppShellLoading } from "@/components/app/shell/app-shell";
import { ServiceWorkerRegister } from "@/components/settings/sw-register";
import { MentionMeStyle } from "@/components/editor/mention-me-style";

/**
 * Signed-in area. The shell reads the URL and the session in the browser, so it
 * sits inside Suspense: the server sends a static loading frame and the browser
 * renders the rest (keeps Vercel CPU low).
 */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <Suspense fallback={<AppShellLoading />}>
      <AppShell>
        <ServiceWorkerRegister />
        <MentionMeStyle />
        {children}
      </AppShell>
    </Suspense>
  );
}
