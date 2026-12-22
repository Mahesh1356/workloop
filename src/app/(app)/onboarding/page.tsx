"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { Onboarding } from "@/components/settings/onboarding";

export default function OnboardingPage() {
  useCrumbs([{ label: "Welcome" }]);
  return <Onboarding />;
}
