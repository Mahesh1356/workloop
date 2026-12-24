import { OverviewGridSkeleton } from "@/components/app/skeletons";

/** Shown at once while this page loads (see src/components/app/skeletons.tsx). */
export default function Loading() {
  return <OverviewGridSkeleton search={false} count={3} />;
}
