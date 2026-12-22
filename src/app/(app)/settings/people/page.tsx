"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { AdminGate } from "@/components/settings/admin-page";
import { PeopleSettings } from "@/components/settings/people";

export default function PeoplePage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "People" }]);
  return <AdminGate><PeopleSettings /></AdminGate>;
}
