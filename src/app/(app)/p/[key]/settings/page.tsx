"use client";

import { Suspense } from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import { GitBranch, Settings2, Shapes, SlidersHorizontal, Tag, Users } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { useProject } from "@/components/projects/hooks";
import { GeneralTab } from "@/components/projects/settings/general";
import { MembersTab } from "@/components/projects/settings/members";
import { WorkflowTab } from "@/components/projects/settings/workflow";
import { TypesTab } from "@/components/projects/settings/types";
import { LabelsTab } from "@/components/projects/settings/labels";
import { FieldsTab } from "@/components/projects/settings/fields";

const TABS = [
  { value: "general", label: "General", icon: Settings2 },
  { value: "members", label: "Members", icon: Users },
  { value: "workflow", label: "Workflow", icon: GitBranch },
  { value: "types", label: "Types", icon: Shapes },
  { value: "labels", label: "Labels", icon: Tag },
  { value: "fields", label: "Custom fields", icon: SlidersHorizontal },
] as const;

export default function ProjectSettingsPage() {
  return (
    <Suspense fallback={<SettingsSkeleton />}>
      <SettingsInner />
    </Suspense>
  );
}

function SettingsInner() {
  const params = useParams<{ key: string }>();
  const key = decodeURIComponent(params.key ?? "");
  const { data: detail } = useProject(key);
  const search = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const tab = TABS.some((t) => t.value === search.get("tab")) ? search.get("tab")! : "general";

  if (!detail) return <SettingsSkeleton />;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 md:px-6">
      <div className="mb-5">
        <h1 className="text-lg font-semibold tracking-tight">Project settings</h1>
        <p className="mt-0.5 text-[13px] text-muted-foreground">
          {detail.my_role === "admin" ? "Configure how this project works." : "You can view this project's configuration. Only project admins can change it."}
        </p>
      </div>
      <Tabs value={tab} onValueChange={(v) => router.replace(`${pathname}${v === "general" ? "" : `?tab=${v}`}`, { scroll: false })}>
        <div className="-mx-4 mb-6 overflow-x-auto border-b px-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden">
          <TabsList className="h-10 gap-1 rounded-none bg-transparent p-0">
            {TABS.map((t) => (
              <TabsTrigger
                key={t.value}
                value={t.value}
                className="relative h-10 flex-none gap-1.5 rounded-none border-0 bg-transparent px-2.5 text-[13px] text-muted-foreground shadow-none after:absolute after:inset-x-1.5 after:bottom-0 after:h-0.5 after:rounded-full data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none data-[state=active]:after:bg-primary dark:data-[state=active]:bg-transparent"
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
        <TabsContent value="labels"><LabelsTab detail={detail} /></TabsContent>
        <TabsContent value="fields"><FieldsTab detail={detail} /></TabsContent>
      </Tabs>
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6 md:px-6">
      <Skeleton className="h-6 w-48" />
      <Skeleton className="h-10 w-full" />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}
