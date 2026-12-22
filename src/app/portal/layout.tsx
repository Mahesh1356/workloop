import { Suspense } from "react";
import type { Metadata } from "next";
import { PortalShell } from "@/components/portal/portal-shell";

export const metadata: Metadata = { title: "Client portal" };

export default function PortalLayout({ children }: LayoutProps<"/portal">) {
  return (
    <Suspense fallback={null}>
      <PortalShell>{children}</PortalShell>
    </Suspense>
  );
}
