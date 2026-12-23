"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { ChatAppsAdmin } from "@/components/settings/chat-apps";
import { AdminOnly } from "@/components/settings/settings-nav";
import { useMe } from "@/lib/client/hooks";
import { can } from "@/components/settings/roles-hooks";

/** Slack app, Microsoft Teams bot and Intercom (workspace admins). */
export default function ChatAppsPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Chat apps" }]);
  const { data: me } = useMe();
  if (me && !can(me, "settings.manage")) return <AdminOnly />;
  return <ChatAppsAdmin />;
}
