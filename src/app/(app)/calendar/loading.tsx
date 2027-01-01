import { CardGridSkeleton } from "@/components/app/skeletons";

/** Shown at once while this page loads (see src/components/app/skeletons.tsx). */
export default function Loading() {
  return <div className="px-4 py-6 md:px-6"><CardGridSkeleton count={7} /></div>;
}
