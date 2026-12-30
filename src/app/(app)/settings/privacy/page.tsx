"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { TelemetrySettings } from "@/components/settings/telemetry";

export default function PrivacyPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Privacy & telemetry" }]);
  return <TelemetrySettings />;
}
