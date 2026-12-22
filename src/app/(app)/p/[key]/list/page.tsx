"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { ItemListView } from "@/components/items/list-view";
import { Skeleton } from "@/components/ui/skeleton";

function ListPage() {
  const { key: raw } = useParams<{ key: string }>();
  const key = raw.toUpperCase();
  return <ItemListView key={key} projectKey={key} />;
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
      <ListPage />
    </Suspense>
  );
}
