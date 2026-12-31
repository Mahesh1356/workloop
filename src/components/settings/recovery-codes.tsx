"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, Download, LifeBuoy, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { errorMessage } from "@/components/projects/hooks";
import { post } from "@/lib/client/api";
import { useMe } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { sk, useRecoveryCodes } from "./hooks";
import { Section } from "./settings-nav";

const FILE_NAME = "workloop-recovery-codes.txt";

function codesText(codes: string[], site: string) {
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
 * Settings > Profile > Recovery codes (WL-74). Making codes needs the current
 * password; the codes are shown once, with Copy, Download and Print.
 */
export function RecoveryCodesSection() {
  const qc = useQueryClient();
  const { data: me } = useMe();
  const state = useRecoveryCodes();
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const make = useMutation({
    mutationFn: () => post<{ codes: string[] }>("/profile/recovery-codes", { password }),
    onSuccess: (r) => { setCodes(r.codes); setAsking(false); setPassword(""); },
    onError: (e) => toast.error(errorMessage(e)),
    onSettled: () => qc.invalidateQueries({ queryKey: sk.recoveryCodes }),
  });
  const s = state.data;
  const isAdmin = me?.user.workspace_role === "owner" || me?.user.workspace_role === "admin";
  const none = !!s && s.remaining === 0;
  const site = typeof window === "undefined" ? "" : window.location.origin;
  const text = codes ? codesText(codes, site) : "";

  const copy = () => navigator.clipboard.writeText(text).then(() => toast.success("Codes copied"), () => toast.error("Couldn't copy. Select the codes and copy them instead."));
  const download = () => {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = FILE_NAME;
    a.click();
    URL.revokeObjectURL(url);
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
  };

  return (
    <section id="recovery-codes" className="scroll-mt-16">
      <Section
        title="Recovery codes"
        description="If you forget your password, a recovery code lets you set a new one without email or an admin. Each code works once."
        badge={s ? <Badge variant={none ? "outline" : "secondary"}>{none ? "Not set up" : `${s.remaining} of ${s.total} left`}</Badge> : null}
      >
        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-sm text-muted-foreground">
            {state.isPending ? (
              <Skeleton className="h-4 w-48" />
            ) : none ? (
              isAdmin ? (
                <span className="text-foreground">You manage this workspace. Make recovery codes now, so you can always get back in.</span>
              ) : (
                "You have no recovery codes yet."
              )
            ) : s?.createdAt ? (
              `Made ${relativeTime(s.createdAt)}. ${s.remaining <= 3 ? "Running low: make new ones soon." : ""}`
            ) : null}
          </div>
          <Button size="sm" variant={none ? "default" : "outline"} onClick={() => setAsking(true)}>
            <LifeBuoy /> {none ? "Make recovery codes" : "Make new codes"}
          </Button>
        </div>
      </Section>

      <Dialog open={asking} onOpenChange={(o) => { setAsking(o); if (!o) setPassword(""); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{none ? "Make recovery codes" : "Make new recovery codes"}</DialogTitle>
            <DialogDescription>
              {none ? "Enter your password to continue." : "Your old codes stop working. Enter your password to continue."}
            </DialogDescription>
          </DialogHeader>
          <form id="rc-form" className="grid gap-1.5" onSubmit={(e) => { e.preventDefault(); if (password) make.mutate(); }}>
            <input type="email" autoComplete="username" className="hidden" readOnly value="" />
            <Label htmlFor="rc-password">Current password</Label>
            <Input id="rc-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsking(false)}>Cancel</Button>
            <Button form="rc-form" type="submit" disabled={!password || make.isPending}>{make.isPending ? <ButtonSpinner /> : null} Make codes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!codes} onOpenChange={(o) => { if (!o) setCodes(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Save your recovery codes</DialogTitle>
            <DialogDescription>You won&apos;t see these again. Keep them somewhere safe, such as a password manager.</DialogDescription>
          </DialogHeader>
          <ul aria-label="Recovery codes" className="grid grid-cols-2 gap-2 rounded-lg border bg-muted/40 p-3 font-mono text-sm">
            {codes?.map((c) => <li key={c} className="text-center tracking-wider">{c}</li>)}
          </ul>
          <Alert>
            <AlertDescription>Anyone with a code and your email can reset your password. Don&apos;t share them.</AlertDescription>
          </Alert>
          <DialogFooter className="gap-2 sm:justify-between">
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={copy}><Copy /> Copy</Button>
              <Button variant="outline" size="sm" onClick={download}><Download /> Download</Button>
              <Button variant="outline" size="sm" onClick={print}><Printer /> Print</Button>
            </div>
            <Button size="sm" onClick={() => setCodes(null)}>I saved them</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
