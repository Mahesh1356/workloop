"use client";

import { Suspense } from "react";
import { WqlSearch } from "@/components/wql/wql-search";

/** Advanced search: tickets in every project, docs and forms, with WQL. */
export default function AdvancedSearchPage() {
  return (
    <Suspense fallback={null}>
      <WqlSearch />
    </Suspense>
  );
}
