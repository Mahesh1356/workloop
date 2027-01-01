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
import { connectUrl, useCalendarState, useDisconnect, type ProviderState } from "./hooks";

const BRAND = { google: "google_meet", microsoft: "teams", zoom: "zoom" } as const;

/** What the account does for me on the Calendar, in a few words. */
function calendarLine(p: ProviderState): string | null {
  if (p.provider === "zoom") return null;
  if (p.calendar === "org") return "Your meetings show from your company's account.";
  if (p.calendar === "personal") return "Your meetings show on the Calendar.";
  if (p.connected && !p.connected.expired && !p.connected.can_read) return "Connect again and allow reading your calendar, so your meetings show.";
  return null;
}

/** My Google, Microsoft and Zoom accounts: connect one to schedule meetings and show my meetings. */
export function AccountsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const q = useCalendarState();
  const { data: me } = useMe();
  const off = useDisconnect();
  const admin = can(me, "settings.manage");
  const shown = (q.data ?? []).filter((p) => p.available || p.connected || p.calendar);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Meeting accounts</DialogTitle>
          <DialogDescription>
            Connect your accounts to schedule meetings and show your meetings on the Calendar. Only meetings and out of office are shown; people who aren&apos;t
            in a meeting see just &ldquo;Meeting&rdquo; and the time.
          </DialogDescription>
        </DialogHeader>
        {q.isPending ? (
          <Skeleton className="h-16 w-full rounded-lg" />
        ) : q.error ? (
          <p className="text-ui text-destructive">{errorText(q.error, "Couldn't load your accounts.")}</p>
        ) : !shown.length ? (
          <div className="space-y-3 rounded-lg border border-dashed p-4 text-ui text-muted-foreground">
            <p>
              {admin
                ? "Set up Google, Microsoft or Zoom for the workspace first."
                : "Meetings aren't set up yet. Ask a workspace admin to turn on Google, Microsoft or Zoom."}
            </p>
            {admin ? (
              <Button size="sm" asChild>
                <Link href="/settings/meetings">Open Settings › Meetings</Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <ul className="space-y-2">
            {shown.map((p) => {
              const { provider, available, connected } = p;
              const line = calendarLine(p);
              const again = !!connected && !connected.expired && !connected.can_read && provider !== "zoom" && p.calendar !== "org";
              return (
                <li key={provider} className="flex flex-wrap items-center gap-3 rounded-lg border p-3">
                  <BrandTile brand={BRAND[provider]} />
                  <div className="min-w-0 flex-1">
                    <p className="text-ui font-medium">{PROVIDER_NAME[provider]}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {!connected
                        ? p.calendar === "org"
                          ? "No need to connect for your calendar"
                          : "Not connected"
                        : !available
                          ? "Turned off by an admin"
                          : connected.expired
                            ? "Sign-in expired. Connect again."
                            : connected.email}
                    </p>
                    {line ? <p className="mt-0.5 text-xs text-muted-foreground">{line}</p> : null}
                  </div>
                  <div className="flex gap-1">
                    {connected ? (
                      <PendingButton
                        size="sm"
                        variant="ghost"
                        pending={off.isPending && off.variables === provider}
                        onClick={() =>
                          off.mutate(provider, {
                            onSuccess: () => toast.success("Account disconnected", { description: "Meetings you already scheduled stay." }),
                            onError: (e) => toast.error(errorText(e, "Couldn't disconnect")),
                          })
                        }
                      >
                        Disconnect
                      </PendingButton>
                    ) : null}
                    {available && (!connected || connected.expired || again) ? (
                      <Button size="sm" asChild>
                        <a href={connectUrl(provider)}>{connected ? "Connect again" : "Connect"}</a>
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
