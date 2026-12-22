"use client";

import { Suspense, type ReactNode } from "react";
import { SpaceLayout } from "@/components/docs/space-layout";

export default function SpaceFrame({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <SpaceLayout>{children}</SpaceLayout>
    </Suspense>
  );
}
