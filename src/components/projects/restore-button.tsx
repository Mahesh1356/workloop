"use client";

import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ButtonSpinner } from "@/components/common/pending-button";
import { useProjectMutation } from "./hooks";

/** Restore from trash, or un-archive (project admins). */
export function RestoreButton({ projectKey, trashed, size = "xs" }: { projectKey: string; trashed: boolean; size?: "xs" | "sm" }) {
  const m = useProjectMutation(projectKey, () => ({ method: "post", path: "/restore" }), { success: trashed ? "Project restored" : "Project unarchived" });
  return (
    <Button size={size} variant="outline" className="bg-background" disabled={m.isPending} onClick={() => m.mutate(undefined)}>
      {m.isPending ? <ButtonSpinner /> : <RotateCcw />} {trashed ? "Restore" : "Unarchive"}
    </Button>
  );
}
