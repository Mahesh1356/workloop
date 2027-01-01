"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { AutomationSettings } from "@/components/settings/automations";

export default function AutomationsSettingsPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Automations" }]);
  return <AutomationSettings />;
}
