"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { AboutSettings } from "@/components/settings/about";

export default function AboutPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "About" }]);
  return <AboutSettings />;
}
