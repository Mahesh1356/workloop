"use client";

import { useParams } from "next/navigation";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { FlowList } from "@/components/automations/flow-list";

export default function AutomationsPage() {
  const { key: raw } = useParams<{ key: string }>();
  const key = decodeURIComponent(raw).toUpperCase();
  useCrumbs([{ label: key, href: `/p/${key}` }, { label: "Automations" }]);
  return <FlowList key={key} projectKey={key} />;
}
