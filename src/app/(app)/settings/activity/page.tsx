"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { AdminGate } from "@/components/settings/admin-page";
import { ActivitySettings } from "@/components/settings/activity";

export default function ActivityPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Activity" }]);
  return <AdminGate><ActivitySettings /></AdminGate>;
}
