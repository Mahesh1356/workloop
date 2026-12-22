"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export async function copyText(text: string, what = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(what);
    return true;
  } catch {
    toast.error("Couldn't copy. Select the text and copy it yourself.");
    return false;
  }
}

/** Read-only monospace value with a copy button. */
export function CopyField({ value, label, secret, className }: { value: string; label: string; secret?: boolean; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className={cn("flex min-w-0 items-center gap-1 rounded-md border bg-muted/40 py-1 pr-1 pl-2.5", secret && "border-amber-500/40 bg-amber-500/5", className)}>
      <code className="min-w-0 flex-1 truncate font-mono text-[12px] select-all" title={secret ? undefined : value}>{value}</code>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-7 shrink-0"
        aria-label={`Copy ${label}`}
        onClick={async () => {
          if (await copyText(value, `${label} copied`)) {
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          }
        }}
      >
        {done ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5" />}
      </Button>
    </div>
  );
}
