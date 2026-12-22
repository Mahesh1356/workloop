"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { NotificationSettings } from "@/components/notifications/settings";

export default function NotificationSettingsPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Notifications" }]);
  return <NotificationSettings />;
}
