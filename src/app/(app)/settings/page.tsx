"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useCrumbs } from "@/components/app/shell/topbar-context";
import { GeneralSettings } from "@/components/settings/general";
import { isAdmin, useMe } from "@/lib/client/hooks";

export default function SettingsPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "General" }]);
  const { data: me } = useMe();
  const router = useRouter();
  const admin = isAdmin(me);
  useEffect(() => {
    if (me && !admin) router.replace("/settings/profile");
  }, [me, admin, router]);
  if (!me || !admin) return null;
  return <GeneralSettings />;
}
