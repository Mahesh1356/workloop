"use client";

import { Suspense } from "react";
import { useParams } from "next/navigation";
import { SpaceHome } from "@/components/docs/space-home";

function SpaceRoute() {
  const { spaceId } = useParams<{ spaceId: string }>();
  return <SpaceHome key={spaceId} spaceId={spaceId} />;
}

export default function SpacePage() {
  return (
    <Suspense>
      <SpaceRoute />
    </Suspense>
  );
}
