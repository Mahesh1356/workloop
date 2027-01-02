import { CombinedBoardSkeleton } from "@/components/app/skeletons";

/** Shown at once while this page loads, so the click feels instant. */
export default function Loading() {
  return <CombinedBoardSkeleton />;
}
