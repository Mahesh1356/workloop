"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { LifeBuoy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RecoveryCodesSave } from "@/components/auth/recovery-codes-save";
import { errorMessage } from "@/components/projects/hooks";
import { post } from "@/lib/client/api";
import { qk } from "@/lib/client/hooks";
import { relativeTime } from "@/lib/shared/dates";
import { sk, useRecoveryCodes } from "./hooks";
import { Section } from "./settings-nav";

/**
 * Settings > Profile > Recovery codes (WL-74). Making codes needs the current
 * password; the codes are shown once and must be saved before the window closes.
 */
export function RecoveryCodesSection() {
  const qc = useQueryClient();
  const state = useRecoveryCodes();
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const make = useMutation({
    mutationFn: () => post<{ codes: string[] }>("/profile/recovery-codes", { password }),
    onSuccess: (r) => {
      setCodes(r.codes);
      setAsking(false);
      setPassword("");
    },
    onSettled: () => Promise.all([qc.invalidateQueries({ queryKey: sk.recoveryCodes }), qc.invalidateQueries({ queryKey: qk.me })]),
    onError: (e) => toast.error(errorMessage(e)),
  });
  const s = state.data;
  const none = !!s && s.remaining === 0;
  return (
    <section id="recovery-codes" className="scroll-mt-16">
      <Section
        icon={<LifeBuoy />}
        tone="green"
        title="Recovery codes"
        description="If you forget your password, a recovery code lets you set a new one without email or an admin. Each code works once."
        badge={s ? <Badge variant={none ? "outline" : "secondary"}>{none ? "Not set up" : `${s.remaining} of ${s.total} left`}</Badge> : null}
      >
        <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-sm text-muted-foreground">
            {state.isPending ? (
              <Skeleton className="h-4 w-48" />
            ) : none ? (
              "You have no recovery codes left. Make new ones."
            ) : s?.createdAt ? (
              `Made ${relativeTime(s.createdAt)}. ${s.remaining <= 3 ? "Running low: make new ones soon." : ""}`
            ) : null}
          </div>
          <Button size="sm" variant={none ? "default" : "outline"} onClick={() => setAsking(true)}>
            <LifeBuoy /> {none ? "Make recovery codes" : "Make new codes"}
          </Button>
        </div>
      </Section>

      <Dialog
        open={asking}
        onOpenChange={(o) => {
          setAsking(o);
          if (!o) setPassword("");
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{none ? "Make recovery codes" : "Make new recovery codes"}</DialogTitle>
            <DialogDescription>{none ? "Enter your password to continue." : "Your old codes stop working. Enter your password to continue."}</DialogDescription>
          </DialogHeader>
          <form
            id="rc-form"
            className="grid gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              if (password) make.mutate();
            }}
          >
            <input type="email" autoComplete="username" className="hidden" readOnly value="" />
            <Label htmlFor="rc-password">Current password</Label>
            <Input id="rc-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus />
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAsking(false)}>
              Cancel
            </Button>
            <Button form="rc-form" type="submit" disabled={!password || make.isPending}>
              {make.isPending ? <ButtonSpinner /> : null} Make codes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!codes}>
        <DialogContent showCloseButton={false} onEscapeKeyDown={(e) => e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Save your recovery codes</DialogTitle>
            <DialogDescription>Your old codes no longer work. Save these before you close this window.</DialogDescription>
          </DialogHeader>
          <RecoveryCodesSave codes={codes ?? []} onDone={() => setCodes(null)} doneLabel="Done" />
        </DialogContent>
      </Dialog>
    </section>
  );
}
