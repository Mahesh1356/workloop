"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PendingButton } from "@/components/common/pending-button";
import { errorText } from "@/lib/client/action-toast";
import { ArrowUpCircle, ExternalLink, ShieldAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { isAdmin, useMe } from "@/lib/client/hooks";
import { post } from "@/lib/client/api";
import { SupportBanner } from "@/components/support/support-banner";
import { FeedbackDialogHost } from "@/components/support/feedback-dialog";
import { sk, useUpdates, type UpdateInfo } from "./hooks";
import { ReleaseNotes } from "./release-notes";
import { UpdateStepsDialog, useStartUpdate } from "./updates";
import { SiteAddressNotice } from "./site-address";
import { InstallDialog } from "./one-click-update";

/**
 * Banners under the top bar: the update notice (owners and admins) and the
 * once-a-day "Support Workloop" note. Also hosts the "Suggest a feature" dialog.
 */
export function UpdateBanner() {
  const { data: me } = useMe();
  const admin = isAdmin(me);
  return (
    <>
      {admin ? <UpdateNotice /> : null}
      {admin ? <SiteAddressNotice /> : null}
      <SupportBanner />
      <FeedbackDialogHost />
    </>
  );
}

function UpdateNotice() {
  const { data: u } = useUpdates();
  if (!u || !u.available || !u.latest || u.hidden) return null;
  return <Notice u={u} />;
}

function Notice({ u }: { u: UpdateInfo }) {
  const qc = useQueryClient();
  const [notesOpen, setNotesOpen] = useState(false);
  const { open, setOpen, start, installOpen, setInstallOpen } = useStartUpdate();
  const skip = useMutation({
    mutationFn: () => post("/updates/skip", { version: u.latest }),
    onSuccess: () => {
      qc.setQueryData<UpdateInfo>(sk.updates, (old) => (old ? { ...old, hidden: true, skipped: u.latest } : old));
      toast.success(`Skipped Workloop ${u.latest}`, { description: "We'll let you know about the next release." });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't skip this version")),
  });
  const security = u.security;
  return (
    <div
      role="status"
      className={
        security
          ? "border-b border-red-500/30 bg-red-500/[0.07] text-red-900 dark:text-red-200"
          : "border-b bg-primary/[0.05] dark:bg-primary/15"
      }
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-[13px] md:px-4">
        {security ? <ShieldAlert className="size-4 shrink-0 text-red-600" /> : <ArrowUpCircle className="size-4 shrink-0 text-primary" />}
        <p className="min-w-0 flex-1">
          <span className="font-medium">Workloop {u.latest} is available.</span>{" "}
          {security ? <span>This release fixes a security issue. </span> : null}
          {u.notes ? (
            <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => setNotesOpen(true)}>
              What&apos;s new
            </button>
          ) : null}
        </p>
        <div className="flex items-center gap-1.5">
          <Button size="xs" onClick={() => start(u)}>{u.oneClick ? "Update now" : <>Update <ExternalLink /></>}</Button>
          {!security ? (
            <PendingButton size="xs" variant="ghost" onClick={() => skip.mutate()} pending={skip.isPending} className="text-muted-foreground">
              <span className="hidden sm:inline">Skip this version</span>
              <X className="sm:hidden" />
              <span className="sr-only sm:hidden">Skip this version</span>
            </PendingButton>
          ) : null}
        </div>
      </div>
      <Dialog open={notesOpen} onOpenChange={setNotesOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>What&apos;s new in Workloop {u.latest}</DialogTitle>
            <DialogDescription>You&apos;re running {u.current}. Updates never install by themselves.</DialogDescription>
          </DialogHeader>
          {u.notes ? <ReleaseNotes text={u.notes} className="max-h-[50svh] overflow-y-auto text-sm leading-relaxed" /> : null}
          <DialogFooter>
            {u.url ? (
              <Button variant="ghost" asChild>
                <a href={u.url} target="_blank" rel="noreferrer">Release page <ExternalLink /></a>
              </Button>
            ) : null}
            <Button onClick={() => { setNotesOpen(false); start(u); }}>Update</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <UpdateStepsDialog open={open} onOpenChange={setOpen} version={u.latest} />
      <InstallDialog open={installOpen} onOpenChange={setInstallOpen} version={u.latest} />
    </div>
  );
}
