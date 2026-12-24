"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { WorkloadView } from "@/components/items/workload-view";
import { Skeleton } from "@/components/ui/skeleton";

function WorkloadPage() {
  const { key: raw } = useParams<{ key: string }>();
  const key = raw.toUpperCase();
  return <WorkloadView key={key} projectKey={key} />;
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3 p-6">
          <Skeleton className="h-8 w-72" />
          <Skeleton className="h-64 w-full" />
        </div>
      }
    >
      <WorkloadPage />
    </Suspense>
  );
}
