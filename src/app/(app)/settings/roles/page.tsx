"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { RolesSettings } from "@/components/settings/roles";

export default function RolesPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Roles" }]);
  return <RolesSettings />;
}
