"use client";

import { useParams } from "next/navigation";
import { FlowEditor } from "@/components/automations/editor";

export default function FlowPage() {
  const { key: raw, id } = useParams<{ key: string; id: string }>();
  const key = decodeURIComponent(raw).toUpperCase();
  return <FlowEditor key={id} flowId={id} projectKey={key} />;
}
