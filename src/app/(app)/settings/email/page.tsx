"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { EmailAdmin } from "@/components/settings/email";
import { AdminOnly } from "@/components/settings/settings-nav";
import { useMe } from "@/lib/client/hooks";
import { can } from "@/components/settings/roles-hooks";

/** The workspace's email (SMTP) connection (workspace admins). */
export default function EmailSettingsPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Email" }]);
  const { data: me } = useMe();
  if (me && !can(me, "settings.manage")) return <AdminOnly />;
  return <EmailAdmin />;
}
