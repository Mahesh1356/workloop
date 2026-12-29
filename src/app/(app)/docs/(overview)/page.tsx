"use client";

import { SpacesOverview } from "@/components/docs/spaces-overview";
import { OpenDocTabs } from "@/components/docs/open-doc-tabs";
import { useMe } from "@/lib/client/hooks";

export default function DocsPage() {
  const userId = useMe().data?.user.user_id;
  return (
    <>
      {userId ? <OpenDocTabs userId={userId} /> : null}
      <SpacesOverview />
    </>
  );
}
