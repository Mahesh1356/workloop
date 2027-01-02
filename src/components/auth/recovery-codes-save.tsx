"use client";

import { siteOrigin } from "@/lib/client/site-url";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Copy, Download, Loader2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";

const FILE_NAME = "workloop-recovery-codes.txt";

export function recoveryCodesText(codes: string[], site: string) {
  return [
    "Workloop recovery codes",
    `Site: ${site}`,
    `Made: ${new Date().toISOString().slice(0, 10)}`,
    "",
    "Each code works once. Use one on the sign-in page: Forgot password? > Use a recovery code.",
    "Keep this file somewhere safe, such as a password manager.",
    "",
    ...codes,
    "",
  ].join("\n");
}

/**
 * Shows a new set of recovery codes once (WL-74). Saving is required: Continue
 * stays off until the codes were copied, downloaded or printed and the person
 * ticks that they kept them.
 */
export function RecoveryCodesSave({
  codes,
  onDone,
  doneLabel = "Continue",
  busy = false,
}: {
  codes: string[];
  onDone: () => void;
  doneLabel?: string;
  busy?: boolean;
}) {
  const [saved, setSaved] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const checkId = useId();
  const text = recoveryCodesText(codes, siteOrigin());

  const copy = () =>
    navigator.clipboard.writeText(text).then(
      () => {
        setSaved(true);
        toast.success("Codes copied");
      },
      () => toast.error("Couldn't copy. Download or print the codes instead."),
    );
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = FILE_NAME;
    a.style.display = "none";
    // In the page while clicking (Firefox needs that), and the file kept until the download has started.
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 10_000);
    setSaved(true);
  };
  const print = () => {
    const w = window.open("", "_blank", "width=480,height=640");
    if (!w) return toast.error("Couldn't open the print window. Download the codes instead.");
    const pre = w.document.createElement("pre");
    pre.textContent = text;
    pre.style.font = "14px ui-monospace, monospace";
    w.document.title = "Workloop recovery codes";
    w.document.body.appendChild(pre);
    w.print();
    setSaved(true);
  };

  return (
    <div className="grid gap-4">
      <ul aria-label="Recovery codes" className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-3 font-mono text-sm">
        {codes.map((c) => (
          <li key={c} className="text-center tracking-wider">
            {c}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" onClick={copy}>
          <Copy /> Copy
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={download}>
          <Download /> Download
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={print}>
          <Printer /> Print
        </Button>
      </div>
      <Alert>
        <AlertDescription>
          You won&apos;t see these codes again. If you forget your password, one of them lets you set a new one. Anyone with a code and your email can do that
          too, so keep them private.
        </AlertDescription>
      </Alert>
      <div className="flex items-start gap-2">
        <Checkbox id={checkId} checked={confirmed} disabled={!saved} onCheckedChange={(v) => setConfirmed(v === true)} />
        <Label htmlFor={checkId} className="text-sm font-normal leading-snug">
          I saved my recovery codes somewhere safe{saved ? "" : " (copy, download or print them first)"}
        </Label>
      </div>
      <Button type="button" className="w-full" disabled={!saved || !confirmed || busy} onClick={onDone}>
        {busy ? <Loader2 className="animate-spin" /> : null} {doneLabel}
      </Button>
    </div>
  );
}
