"use client";

import { useParams } from "next/navigation";
import { BacklogView } from "@/components/planning/backlog";

export default function BacklogPage() {
  const { key } = useParams<{ key: string }>();
  return <BacklogView key={key} projectKey={decodeURIComponent(key).toUpperCase()} />;
}
