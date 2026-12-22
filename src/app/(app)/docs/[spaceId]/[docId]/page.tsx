"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { DocPage } from "@/components/docs/doc-page";

function DocRoute() {
  const { spaceId, docId } = useParams<{ spaceId: string; docId: string }>();
  return <DocPage key={docId} spaceId={spaceId} docId={docId} />;
}

export default function DocRoutePage() {
  return (
    <Suspense>
      <DocRoute />
    </Suspense>
  );
}
