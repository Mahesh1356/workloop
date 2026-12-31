"use client";

import { toast } from "sonner";
import Link from "@/components/app/link";
import { PendingButton } from "@/components/common/pending-button";
import { BrandTile } from "@/components/integrations/brand-logo";
import { can } from "@/components/settings/roles-hooks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { errorText } from "@/lib/client/action-toast";
import { useMe } from "@/lib/client/hooks";
import { PROVIDER_NAME } from "@/lib/shared/meetings";
import { connectUrl, useCalendarState, useDisconnect } from "./hooks";

/** My Google and Microsoft accounts: connect one to schedule meetings with it. */
export function AccountsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useCalendarState();
  const { data: me } = useMe();
  const off = useDisconnect();
  const admin = can(me, "settings.manage");
  const shown = (q.data ?? []).filter((p) => p.available || p.connected);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Meeting accounts</DialogTitle>
          <DialogDescription>Connect your account to schedule meetings with it. Workloop only makes and cancels its own meetings; it doesn&apos;t show your other events to anyone.</DialogDescription>
        </DialogHeader>
        {q.isPending ? (
          <Skeleton className="h-16 w-full rounded-lg" />
        ) : q.error ? (
          <p className="text-ui text-destructive">{errorText(q.error, "Couldn't load your accounts.")}</p>
        ) : !shown.length ? (
          <div className="space-y-3 rounded-lg border border-dashed p-4 text-ui text-muted-foreground">
            <p>{admin ? "Set up Google Meet or Microsoft Teams for the workspace first." : "Meetings aren't set up yet. Ask a workspace admin to turn on Google Meet or Microsoft Teams."}</p>
            {admin ? <Button size="sm" asChild><Link href="/settings/meetings">Open Settings › Meetings</Link></Button> : null}
          </div>
        ) : (
          <ul className="space-y-2">
            {shown.map(({ provider, available, connected }) => (
              <li key={provider} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                <BrandTile brand={provider === "google" ? "google_meet" : "teams"} />
                <div className="min-w-0 flex-1">
                  <p className="text-ui font-medium">{PROVIDER_NAME[provider]}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {!connected ? "Not connected" : !available ? "Turned off by an admin" : connected.expired ? "Sign-in expired. Connect again." : connected.email}
                  </p>
                </div>
                <div className="flex gap-1">
                  {connected ? (
                    <PendingButton
                      size="sm"
                      variant="ghost"
                      pending={off.isPending && off.variables === provider}
                      onClick={() => off.mutate(provider, { onSuccess: () => toast.success("Account disconnected", { description: "Meetings you already scheduled stay." }), onError: (e) => toast.error(errorText(e, "Couldn't disconnect")) })}
                    >
                      Disconnect
                    </PendingButton>
                  ) : null}
                  {available && (!connected || connected.expired) ? <Button size="sm" asChild><a href={connectUrl(provider)}>Connect</a></Button> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
