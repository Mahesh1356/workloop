"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject } from "@/components/projects/hooks";
import { GithubConnections } from "@/components/integrations/github-connections";
import { PortalSettings } from "@/components/integrations/portal-settings";
import { NotificationChannels } from "@/components/integrations/notification-channels";
import { IntegrationsOverview, type SetupRequest } from "@/components/integrations/integrations-overview";

export default function ProjectIntegrationsPage() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key ?? "");
  const { data: detail } = useProject(key);
  // A card's Set up or Add channel opens that section's window here, instead of scrolling down to it.
  const [setup, setSetup] = useState<SetupRequest | null>(null);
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
      <IntegrationsOverview projectKey={projectKey} canManage={canManage} onSetUp={setSetup} />
      <div className="space-y-5">
        <h2 className="text-sm font-semibold tracking-tight text-muted-foreground">Set up in this project</h2>
        <div id="repositories" className="scroll-mt-20">
          <GithubConnections
            projectKey={projectKey}
            canManage={canManage}
            addProvider={setup?.kind === "repo" ? setup.provider : null}
            onAddClosed={() => setSetup(null)}
          />
        </div>
        <div id="notifications" className="scroll-mt-20">
          <NotificationChannels
            scope={{ project: projectKey }}
            addKind={setup?.kind === "channel" ? setup.channel : null}
            onAddClosed={() => setSetup(null)}
          />
        </div>
        <PortalSettings projectKey={projectKey} canManage={canManage} />
      </div>
    </div>
  );
}
