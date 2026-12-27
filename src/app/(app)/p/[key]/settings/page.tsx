"use client";

import { Suspense } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { GitBranch, Presentation, Settings2, Shapes, SignalHigh, SlidersHorizontal, Tag, Users } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ProjectSettingsSkeleton } from "@/components/app/skeletons";
import { useProject } from "@/components/projects/hooks";
import { GeneralTab } from "@/components/projects/settings/general";
import { MembersTab } from "@/components/projects/settings/members";
import { WorkflowTab } from "@/components/projects/settings/workflow";
import { TypesTab } from "@/components/projects/settings/types";
import { LabelsTab } from "@/components/projects/settings/labels";
import { PrioritiesTab } from "@/components/projects/settings/priorities";
import { FieldsTab } from "@/components/projects/settings/fields";
import { PortalSettings } from "@/components/integrations/portal-settings";

const TABS = [
  { value: "general", label: "General", icon: Settings2 },
  { value: "members", label: "Members", icon: Users },
  { value: "workflow", label: "Workflow", icon: GitBranch },
  { value: "types", label: "Types", icon: Shapes },
  { value: "priorities", label: "Priorities", icon: SignalHigh },
  { value: "labels", label: "Labels", icon: Tag },
  { value: "fields", label: "Custom fields", icon: SlidersHorizontal },
  { value: "portal", label: "Client portal", icon: Presentation },
] as const;

export default function ProjectSettingsPage() {
  return (
    <Suspense fallback={<ProjectSettingsSkeleton />}>
      <SettingsInner />
    </Suspense>
  );
}

function SettingsInner() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key ?? "");
  const { data: detail } = useProject(key);
  const search = useSearchParams();
  const pathname = usePathname();
  const tab = TABS.some((t) => t.value === search.get("tab")) ? search.get("tab")! : "general";

  if (!detail) return <ProjectSettingsSkeleton />;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-4 md:px-6 md:py-6">
      <div className="mb-5">
        <h1 className="text-base font-semibold tracking-tight md:text-lg">Project settings</h1>
        <p className="mt-0.5 text-ui text-muted-foreground">
          {detail.my_role === "admin" ? "Configure how this project works." : "You can view this project's configuration. Only project admins can change it."}
        </p>
      </div>
      {/* Tabs switch in the browser (no server round trip); Next.js keeps useSearchParams in step. */}
      <Tabs value={tab} onValueChange={(v) => window.history.replaceState(null, "", `${pathname}${v === "general" ? "" : `?tab=${v}`}`)}>
        <div className="-mx-4 mb-6 overflow-x-auto border-b px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
          <TabsList className="h-10 gap-1 rounded-none bg-transparent p-0">
            {TABS.map((t) => (
              <TabsTrigger
                key={t.value}
                value={t.value}
                className="relative h-10 flex-none gap-1.5 rounded-none border-0 bg-transparent px-2.5 text-ui text-muted-foreground shadow-none after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:bg-primary dark:data-[state=active]:bg-transparent"
              >
                <t.icon className="size-4" /> {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value="general"><GeneralTab detail={detail} /></TabsContent>
        <TabsContent value="members"><MembersTab detail={detail} /></TabsContent>
        <TabsContent value="workflow"><WorkflowTab detail={detail} /></TabsContent>
        <TabsContent value="types"><TypesTab detail={detail} /></TabsContent>
        <TabsContent value="priorities"><PrioritiesTab detail={detail} /></TabsContent>
        <TabsContent value="labels"><LabelsTab detail={detail} /></TabsContent>
        <TabsContent value="fields"><FieldsTab detail={detail} /></TabsContent>
        <TabsContent value="portal"><PortalSettings projectKey={detail.project.key} canManage={detail.my_role === "admin"} /></TabsContent>
      </Tabs>
    </div>
  );
}

