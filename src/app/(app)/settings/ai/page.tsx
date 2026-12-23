"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { AiConnectionAdmin } from "@/components/settings/ai-connection";
import { AdminOnly } from "@/components/settings/settings-nav";
import { isAdmin, useMe } from "@/lib/client/hooks";

/** AI connection (MCP): workspace switches and setup steps (admins). */
export default function AiConnectionPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "AI connection" }]);
  const { data: me } = useMe();
  if (me && !isAdmin(me)) return <AdminOnly />;
  return <AiConnectionAdmin />;
}
