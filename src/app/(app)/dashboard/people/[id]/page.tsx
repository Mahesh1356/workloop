"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { DashboardSkeleton } from "@/components/app/skeletons";
import { PersonView } from "@/components/dashboard/person-view";

/** One person's work for 1:1s (WL-14). /dashboard/people/me is your own. */
export default function PersonPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  return <PersonView key={id} id={id} />;
}
