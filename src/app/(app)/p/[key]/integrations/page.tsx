"use client";

import { useParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject } from "@/components/projects/hooks";
import { GithubConnections } from "@/components/integrations/github-connections";
import { PortalSettings } from "@/components/integrations/portal-settings";
import { NotificationChannels } from "@/components/integrations/notification-channels";

export default function ProjectIntegrationsPage() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key ?? "");
  const { data: detail } = useProject(key);
  if (!detail) {
    return (
      <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 md:px-6">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-48 w-full rounded-xl" />
      </div>
    );
  }
  const canManage = detail.my_role === "admin";
  const projectKey = detail.project.key;
  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-4 py-6 md:px-6">
      <div>
        <h1 className="text-lg font-semibold tracking-tight">Integrations</h1>
        <p className="mt-0.5 text-[13px] text-muted-foreground">Connect code to tickets, post updates to chat apps and share progress with clients.</p>
      </div>
      <GithubConnections projectKey={projectKey} canManage={canManage} />
      <NotificationChannels scope={{ project: projectKey }} />
      <PortalSettings projectKey={projectKey} canManage={canManage} />
    </div>
  );
}
