"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { AdminGate } from "@/components/settings/admin-page";
import { TeamsSettings } from "@/components/settings/teams";

export default function TeamsPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Teams" }]);
  return <AdminGate><TeamsSettings /></AdminGate>;
}
