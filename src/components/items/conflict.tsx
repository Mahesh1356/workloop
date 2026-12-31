"use client";

import { useSyncExternalStore } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { trackUsage } from "@/lib/client/usage";

/**
 * "Someone else changed <field>: keep mine / keep theirs". useUpdateItem awaits
 * askConflict(); <ConflictDialogHost/> (mounted once by ItemSheetProvider) shows it.
 */
type Pending = { fields: string[]; title: string; resolve: (choice: "mine" | "theirs") => void };

let pending: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function askConflict(fields: string[], title: string): Promise<"mine" | "theirs"> {
  trackUsage("edit_conflict_shown");
  return new Promise((resolve) => {
    pending?.resolve("theirs");
    pending = { fields, title, resolve };
    emit();
  });
}

const FIELD_LABELS: Record<string, string> = {
  title: "the title",
  description: "the description",
  status_id: "the status",
  assignee_id: "the assignee",
  priority: "the priority",
  type_id: "the type",
  label_ids: "the labels",
  component_ids: "the components",
  story_points: "the estimate",
  sprint_id: "the sprint",
  milestone_id: "the milestone",
  start_date: "the start date",
  due_date: "the due date",
  parent_id: "the parent",
  is_blocked: "the blocked flag",
  pr_url: "the pull request link",
  rank: "the order",
  custom_fields: "a custom field",
};

export function fieldLabel(f: string) {
  return FIELD_LABELS[f] ?? f.replace(/_id$/, "").replace(/_/g, " ");
}

export function ConflictDialogHost() {
  const p = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => pending,
    () => null,
  );
  const choose = (c: "mine" | "theirs") => {
    const cur = pending;
    pending = null;
    emit();
    cur?.resolve(c);
  };
  const what = p ? p.fields.map(fieldLabel).join(", ").replace(/, ([^,]*)$/, " and $1") : "";
  return (
    <AlertDialog open={!!p} onOpenChange={(o) => !o && choose("theirs")}>
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>Someone else changed {what}</AlertDialogTitle>
          <AlertDialogDescription>
            While you were editing <span className="font-medium text-foreground">{p?.title}</span>, a teammate saved a different value. Which one should we keep?
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <Button variant="outline" onClick={() => choose("theirs")}>
            Keep theirs
          </Button>
          <Button onClick={() => choose("mine")}>Keep mine</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
