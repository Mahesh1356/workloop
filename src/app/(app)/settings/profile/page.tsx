"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { ProfileSettings } from "@/components/settings/profile";

export default function ProfilePage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Profile" }]);
  return <ProfileSettings />;
}
