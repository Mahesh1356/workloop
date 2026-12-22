"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { AdminGate } from "@/components/settings/admin-page";
import { UpdatesSettings } from "@/components/settings/updates";

export default function UpdatesPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Updates" }]);
  return <AdminGate><UpdatesSettings /></AdminGate>;
}
