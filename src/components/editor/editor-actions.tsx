"use client";

import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { PendingButton } from "@/components/common/pending-button";
import { cn } from "@/lib/utils";

/**
 * Save and Cancel under a rich-text editor (ticket description, comments).
 * Save is greyed out until there's something to save. Pressing a button
 * doesn't take focus from the editor; Save and Cancel decide where it goes.
 */
export function EditorActions({
  saveLabel = "Save",
  canSave,
  saving,
  onSave,
  onCancel,
  note,
  className,
}: {
  saveLabel?: string;
  canSave: boolean;
  saving: boolean;
  onSave: () => void;
  /** Leave out to hide Cancel. */
  onCancel?: () => void;
  /** Short status next to the buttons, e.g. "Unsaved changes". */
  note?: string | null;
  className?: string;
}) {
  return (
    <div
      className={cn("flex items-center gap-2", className)}
      // Keep the editor focused while a button is pressed: losing focus hides the toolbar above,
      // which moves these buttons up so the click would land beside them.
      onMouseDown={(e) => e.preventDefault()}
    >
      <PendingButton size="xs" onClick={onSave} pending={saving} disabled={!canSave}>
        {saveLabel}
      </PendingButton>
      {onCancel ? (
        <Button size="xs" variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
      ) : null}
      {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
      <span className="ml-auto hidden text-xs text-muted-foreground sm:inline">
        <Kbd>⌘</Kbd> <Kbd>Enter</Kbd> to {saveLabel.toLowerCase()}
      </span>
    </div>
  );
}
