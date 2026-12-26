"use client";

import { Suspense } from "react";
import { WqlSearch } from "@/components/wql/wql-search";

/** All tickets: search every project (and docs and forms) with WQL. */
export default function AllTicketsPage() {
  return (
    <Suspense fallback={null}>
      <WqlSearch />
    </Suspense>
  );
}
