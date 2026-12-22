"use client";

import { useCrumbs } from "@/components/app/shell/topbar-context";
import { MediaLibrary } from "@/components/media/media-library";

/** Media library. Admins see every file; everyone else sees "My uploads". */
export default function MediaPage() {
  useCrumbs([{ label: "Settings", href: "/settings" }, { label: "Media library" }]);
  return <MediaLibrary />;
}
