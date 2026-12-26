"use client";

import { useEffect, useState } from "react";
import { Lightbulb } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FeedbackForm } from "./feedback-form";

/** Opens on the "workloop:suggest" window event (from the user menu). */
export function FeedbackDialogHost() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener("workloop:suggest", on);
    return () => window.removeEventListener("workloop:suggest", on);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Lightbulb className="size-4 text-(--tone-yellow)" /> Suggest a feature</DialogTitle>
          <DialogDescription>Workloop is built in the open. Good ideas from teams like yours shape what comes next.</DialogDescription>
        </DialogHeader>
        {open ? <FeedbackForm compact onSent={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}
