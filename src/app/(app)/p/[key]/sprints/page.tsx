"use client";

import { useParams } from "next/navigation";
import { SprintsView } from "@/components/planning/sprints-view";

export default function SprintsPage() {
  const { key } = useParams<{ key: string }>();
  return <SprintsView key={key} projectKey={decodeURIComponent(key).toUpperCase()} />;
}
