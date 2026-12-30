"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { PrivacySettings } from "@/components/settings/privacy";

export default function PrivacyPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Privacy" }]);
  return <PrivacySettings />;
}
