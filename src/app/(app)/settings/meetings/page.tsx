"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { MeetingAppsAdmin } from "@/components/settings/meeting-apps";
import { AdminOnly } from "@/components/settings/settings-nav";
import { useMe } from "@/lib/client/hooks";
import { can } from "@/components/settings/roles-hooks";

/** Google Meet and Microsoft Teams apps for meetings (workspace admins). */
export default function MeetingsSettingsPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Meetings" }]);
  const { data: me } = useMe();
  if (me && !can(me, "settings.manage")) return <AdminOnly />;
  return <MeetingAppsAdmin />;
}
