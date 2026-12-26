"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { ArrowUpCircle, CheckCircle2, ExternalLink, RefreshCw, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { get, post } from "@/lib/client/api";
import { sk, useUpdates, type UpdateInfo } from "./hooks";
import { SettingsPage } from "./settings-nav";
import { ReleaseNotes } from "./release-notes";
import { timeAgo } from "./format";
import { UpdateOptions, UpdatePanel } from "./one-click-update";

export function UpdatesSettings() {
  const { data, isLoading } = useUpdates();
  const qc = useQueryClient();
  const check = useMutation({
    mutationFn: () => get<UpdateInfo>("/updates?refresh=1"),
    onSuccess: (d) => {
      qc.setQueryData(sk.updates, d);
      toast.success(d.available ? `Workloop ${d.latest} is available` : "You're on the latest version");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't check for updates")),
  });
  return (
    <SettingsPage
      title="Updates"
      description="Nothing updates by itself. When a new release is out, you choose when to install it."
      actions={<Button size="sm" variant="outline" onClick={() => check.mutate()} disabled={check.isPending}>{check.isPending ? <ButtonSpinner /> : <RefreshCw />} Check now</Button>}
    >
      {isLoading || !data ? <Skeleton className="h-40 rounded-xl" /> : <UpdateCard u={data} />}
      <UpdateOptions />
    </SettingsPage>
  );
}

/**
 * Update always opens one side panel: it connects GitHub first if needed, then installs.
 * Updating by hand lives in the guide on the website (linked from the panel and Settings).
 */
export function useStartUpdate() {
  const [panelOpen, setPanelOpen] = useState(false);
  const start = () => setPanelOpen(true);
  return { start, panelOpen, setPanelOpen };
}

function UpdateCard({ u }: { u: UpdateInfo }) {
  const qc = useQueryClient();
  const { start, panelOpen, setPanelOpen } = useStartUpdate();
  const skip = useMutation({
    mutationFn: () => post("/updates/skip", { version: u.latest }),
    onSuccess: () => { toast.success(`Skipped ${u.latest}`, { description: "We'll tell you about the next release." }); void qc.invalidateQueries({ queryKey: sk.updates }); },
    onError: (e) => toast.error(errorText(e, "Couldn't skip this version")),
  });
  return (
    <section className="rounded-xl border bg-card">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${u.available ? (u.security ? "bg-red-500/10 text-red-600" : "bg-primary/10 text-primary") : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"}`}>
          {u.available ? (u.security ? <ShieldAlert className="size-5" /> : <ArrowUpCircle className="size-5" />) : <CheckCircle2 className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">
            {u.available ? `Workloop ${u.latest} is available` : "You're up to date"}
            {u.security ? <Badge variant="destructive">Security fix</Badge> : null}
            {u.hidden ? <Badge variant="secondary" className="font-normal">Skipped</Badge> : null}
          </h2>
          <p className="text-sm text-muted-foreground">
            Running <span className="font-mono">{u.current}</span> · checked {timeAgo(u.checkedAt).toLowerCase()}
            {!u.latest ? " · no published releases found yet" : null}
          </p>
        </div>
        {u.available ? (
          <div className="flex flex-wrap gap-2">
            {!u.security && !u.hidden ? <PendingButton variant="ghost" size="sm" onClick={() => skip.mutate()} pending={skip.isPending}>Skip this version</PendingButton> : null}
            <Button size="sm" onClick={() => start()}>Update now</Button>
          </div>
        ) : null}
      </div>
      {u.available && u.notes ? (
        <div className="border-t px-5 py-4">
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">What&apos;s new</h3>
            {u.url ? <a href={u.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-primary hover:underline">Release page <ExternalLink className="size-3" /></a> : null}
          </div>
          <ReleaseNotes text={u.notes} className="max-h-80 overflow-y-auto text-sm leading-relaxed" />
        </div>
      ) : null}
      <UpdatePanel open={panelOpen} onOpenChange={setPanelOpen} version={u.latest} />
    </section>
  );
}
