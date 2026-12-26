"use client";

import { useParams } from "next/navigation";
import { IntegrationsSkeleton } from "@/components/app/skeletons";
import { useProject } from "@/components/projects/hooks";
import { PortalSettings } from "@/components/integrations/portal-settings";
import { IntegrationsOverview } from "@/components/integrations/integrations-overview";

export default function ProjectIntegrationsPage() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key ?? "");
  const { data: detail } = useProject(key);
  if (!detail) return <IntegrationsSkeleton />;
  const canManage = detail.my_role === "admin";
  const projectKey = detail.project.key;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 py-4 md:px-6 md:py-6">
      <IntegrationsOverview projectKey={projectKey} canManage={canManage} />
      <PortalSettings projectKey={projectKey} canManage={canManage} />
    </div>
  );
}
