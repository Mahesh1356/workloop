"use client";

import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardView } from "@/components/dashboard/dashboard-view";

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 md:px-6"><Skeleton className="h-6 w-40" /><Skeleton className="h-24 w-full rounded-xl" /></div>}>
      <DashboardView />
    </Suspense>
  );
}
