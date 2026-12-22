"use client";

import { useParams } from "next/navigation";
import { PortalView } from "@/components/portal/portal-view";

export default function PortalProjectPage() {
  const params = useParams<{ key: string }>();
  return <PortalView projectKey={decodeURIComponent(params.key ?? "")} />;
}
