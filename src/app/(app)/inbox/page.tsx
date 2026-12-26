"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { InboxView } from "@/components/notifications/inbox-view";

export default function InboxPage() {
  useCrumbs([{ label: "Inbox" }]);
  return <InboxView />;
}
