"use client";

import { useParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject } from "@/components/projects/hooks";
import { PortalSettings } from "@/components/integrations/portal-settings";
import { IntegrationsOverview } from "@/components/integrations/integrations-overview";

export default function ProjectIntegrationsPage() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key ?? "");
  const { data: detail } = useProject(key);
  if (!detail) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 md:px-6">
        <Skeleton className="h-6 w-48" />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
        </div>
      </div>
    );
  }
  const canManage = detail.my_role === "admin";
  const projectKey = detail.project.key;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-8 px-4 py-6 md:px-6">
      <IntegrationsOverview projectKey={projectKey} canManage={canManage} />
      <PortalSettings projectKey={projectKey} canManage={canManage} />
    </div>
  );
}
