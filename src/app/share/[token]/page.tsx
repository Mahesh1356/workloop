import { Suspense } from "react";
import type { Metadata } from "next";
import { PublicDoc } from "@/components/docs/public-doc";

export const metadata: Metadata = {
  title: "Shared page",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

/** Public read-only page: no sign-in. The content is fetched in the browser from the public API. */
export default function SharePage() {
  return (
    <Suspense>
      <PublicDoc />
    </Suspense>
  );
}
