"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { AdminGate } from "@/components/settings/admin-page";
import { SecuritySettings } from "@/components/settings/security";

export default function SecurityPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Security" }]);
  return <AdminGate><SecuritySettings /></AdminGate>;
}
