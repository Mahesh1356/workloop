"use client";

import { Suspense } from "react";
import { useParams, useRouter } from "next/navigation";
import { ItemDetailView } from "@/components/items/item-detail";
import { Skeleton } from "@/components/ui/skeleton";

function ItemPage() {
  const { key: raw, number: n } = useParams<{ key: string; number: string }>();
  const key = raw.toUpperCase();
  const number = Number(n);
  const router = useRouter();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <ItemDetailView key={`${key}-${number}`} projectKey={key} number={number} mode="page" onOpen={(k, num) => router.push(`/p/${k}/items/${num}`)} />
    </div>
  );
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div className="space-y-3 p-8">
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="h-40 w-full" />
        </div>
      }
    >
      <ItemPage />
    </Suspense>
  );
}
