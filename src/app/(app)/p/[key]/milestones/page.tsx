"use client";

import { useParams } from "next/navigation";
import { MilestonesView } from "@/components/planning/milestones-view";

export default function MilestonesPage() {
  const { key } = useParams<{ key: string }>();
  return <MilestonesView key={key} projectKey={decodeURIComponent(key).toUpperCase()} />;
}
