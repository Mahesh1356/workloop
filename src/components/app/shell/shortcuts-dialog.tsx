"use client";

import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { trackUsage } from "@/lib/client/usage";

const SHORTCUTS: [string, string[]][] = [
  ["Search and commands", ["⌘", "K"]],
  ["New ticket", ["C"]],
  ["Toggle sidebar", ["⌘", "B"]],
  ["Show shortcuts", ["?"]],
  ["Close panel or dialog", ["Esc"]],
  ["Save in forms", ["⌘", "Enter"]],
];

export function ShortcutsDialog() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (e.key === "?") {
        trackUsage("keyboard_shortcut_used", "show_shortcuts");
        setOpen(true);
      }
    };
    window.addEventListener("workloop:shortcuts", show);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("workloop:shortcuts", show);
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Work faster without the mouse.</DialogDescription>
        </DialogHeader>
        <div className="divide-y">
          {SHORTCUTS.map(([label, keys]) => (
            <div key={label} className="flex items-center justify-between py-2 text-sm">
              <span>{label}</span>
              <span className="flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
