"use client";

import { useParams } from "next/navigation";
import { ComponentsView } from "@/components/project-components/components-view";

export default function ComponentsPage() {
  const { key } = useParams<{ key: string }>();
  return <ComponentsView key={key} projectKey={decodeURIComponent(key).toUpperCase()} />;
}
