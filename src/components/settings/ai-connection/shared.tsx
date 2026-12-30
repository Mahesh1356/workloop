"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/* ----------------------------------------------------------------------------
 * Shared bits
 * ------------------------------------------------------------------------- */

export type Access = { enabled: boolean; read_only: boolean; allowed: boolean };
export type Token = { id: string; name: string; prefix: string; scopes: ("read" | "write" | "delete")[]; created_at: string; last_used_at: string | null; expires_at: string | null; revoked_at: string | null };

export const TOKEN_PLACEHOLDER = "YOUR_WORKLOOP_TOKEN";

export function serverUrl() {
  return typeof window === "undefined" ? "/api/mcp" : `${window.location.origin}/api/mcp`;
}

export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      toast.error("Couldn't copy. Select the text and copy it yourself.");
    }
  };
  return { copied, copy };
}

export function CopyField({ value, label, mono = true }: { value: string; label: string; mono?: boolean }) {
  const { copied, copy } = useCopy();
  return (
    <div className="flex min-w-0 items-center gap-2">
      <code className={cn("min-w-0 flex-1 truncate rounded-md border bg-muted/40 px-2.5 py-1.5 text-xs", !mono && "font-sans")}>{value}</code>
      <Button type="button" size="sm" variant="outline" onClick={() => copy("v", value)} aria-label={`Copy ${label}`}>
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

export function CodeBlock({ code, label }: { code: string; label: string }) {
  const { copied, copy } = useCopy();
  return (
    <div className="relative">
      <pre className="rounded-xl border bg-muted/40 p-3 pr-24 text-xs leading-relaxed whitespace-pre-wrap break-all">{code}</pre>
      <Button type="button" size="sm" variant="outline" className="absolute top-2 right-2 h-7" onClick={() => copy("c", code)} aria-label={`Copy ${label}`}>
        {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
      </Button>
    </div>
  );
}

