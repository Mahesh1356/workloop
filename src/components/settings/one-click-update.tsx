"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, ExternalLink, GitBranch, Loader2, RotateCw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingButton } from "@/components/common/pending-button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { MANUAL_UPDATE_DOCS_URL } from "@/lib/shared/config";
import { ApiClientError, del, get, patch, post, put } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import { sk, useUpdateLink, type UpdateLink, type UpdateRun } from "./hooks";

/**
 * Settings › Updates, under the update card: the GitHub connection (Connect ahead of time, or
 * Manage to disconnect and turn on automatic updates) and the guide for updating by hand. The
 * form itself is the same one Update's side panel shows.
 */
export function UpdateOptions() {
  const { data } = useUpdateLink();
  const [open, setOpen] = useState(false);
  return (
    <section className="divide-y rounded-xl border bg-card text-sm" data-testid="update-options">
      {data && !data.connected ? (
        <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <span aria-hidden className="size-1.5 rounded-full border border-muted-foreground/60" />
          <p className="min-w-0 flex-1 text-muted-foreground">
            Not connected to GitHub. Update asks for a token the first time, or connect now to turn on automatic updates.
          </p>
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}><GitBranch /> Connect</Button>
        </div>
      ) : null}
      {data?.connected ? (
        <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
          <span aria-hidden className="size-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
          <p className="min-w-0 flex-1">
            <span className="font-medium text-emerald-700 dark:text-emerald-400">Connected</span>
            <span className="text-muted-foreground"> to GitHub · </span>
            <span className="font-mono">{data.repo}</span>
            {data.autoUpdate ? <span className="text-muted-foreground"> · installs new releases automatically</span> : null}
          </p>
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Manage</Button>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
        <p className="min-w-0 flex-1 text-muted-foreground">Not on GitHub and Vercel, or rather do it yourself?</p>
        <a href={MANUAL_UPDATE_DOCS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
          Update by hand <ExternalLink className="size-3.5" />
        </a>
      </div>
      {data ? (
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl" data-testid="github-panel">
            <div className="border-b p-5 pr-12">
              <SheetTitle className="text-base">GitHub connection</SheetTitle>
              <SheetDescription className="mt-1.5 text-[13px]">Update uses it to install new releases into your repository; Vercel then deploys them.</SheetDescription>
            </div>
            <div className="p-5">
              {data.connected ? <Connected link={data} onDisconnected={() => setOpen(false)} /> : <ConnectForm link={data} version={null} />}
            </div>
          </SheetContent>
        </Sheet>
      ) : null}
    </section>
  );
}

/**
 * Paste a GitHub token to connect: in Update's side panel (then the install starts at once), or
 * from Settings › Updates ahead of time (no version: it only connects).
 */
function ConnectForm({ link, version }: { link: UpdateLink; version: string | null }) {
  const qc = useQueryClient();
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState(link.repo ?? link.detectedRepo ?? "");
  const connect = useMutation({
    mutationFn: () => put<UpdateLink>("/updates/github", { token, repo: repo.trim() || null }),
    onSuccess: (d) => {
      qc.setQueryData(sk.updateLink, d);
      void qc.invalidateQueries({ queryKey: sk.updates });
      setToken("");
      toast.success("GitHub connected", {
        description: d.addedWorkflow
          ? `Added the Update Workloop action to ${d.repo}. You can now remove Contents and Workflows from this token on GitHub; Update needs only Actions.`
          : `Update now installs releases in ${d.repo}.`,
      });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't connect GitHub")),
  });
  return (
    <form
      className="space-y-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        if (token.trim()) connect.mutate();
      }}
    >
      <ol className="list-decimal space-y-2 pl-5">
        <li>
          <a href={link.tokenUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
            Create a GitHub token <ExternalLink className="size-3" />
          </a>{" "}
          (the form opens with <strong>Actions</strong>, <strong>Contents</strong> and <strong>Workflows</strong> read and write already chosen). Under <strong>Repository access</strong>, pick <strong>Only select repositories</strong> and choose your Workloop repository, then <strong>Generate token</strong>.
        </li>
        <li>Paste the token here. Workloop checks it, adds the &quot;Update Workloop&quot; action to your repository if it&apos;s missing, keeps the token encrypted and never shows it again.</li>
      </ol>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">Repository</span>
          <Input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/workloop" className="font-mono" />
          {link.detectedRepo ? <span className="block text-xs text-muted-foreground">Found from your Vercel deploy.</span> : null}
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-medium text-muted-foreground">GitHub token</span>
          <Input value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" type="password" autoComplete="off" className="font-mono" />
        </label>
      </div>
      <div className="flex items-center justify-end gap-3">
        {connect.isPending ? (
          <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden />
            Connecting to GitHub and adding the update action if it&apos;s missing…
          </span>
        ) : null}
        <PendingButton type="submit" size="sm" disabled={!token.trim() || !repo.trim()} pending={connect.isPending}>
          <GitBranch /> {version ? `Connect and update to ${version}` : "Connect GitHub"}
        </PendingButton>
      </div>
      <p className="text-xs text-muted-foreground">
        The token works only in that one repository. Workloop uses it to add the &quot;Update Workloop&quot; action once if it&apos;s missing, and to start and follow updates; the action that ships with Workloop does the merge. Tokens made earlier with only Actions still work when the action is already there.
      </p>
    </form>
  );
}

function Connected({ link, onDisconnected }: { link: UpdateLink; onDisconnected?: () => void }) {
  const qc = useQueryClient();
  const auto = useMutation({
    mutationFn: (on: boolean) => patch("/updates/github", { auto_update: on }),
    onSuccess: (_d, on) => {
      void qc.invalidateQueries({ queryKey: sk.updateLink });
      toast.success(on ? "Automatic updates are on" : "Automatic updates are off", {
        description: on ? "Workloop installs each new release within a day of its release." : "You'll choose when to update.",
      });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't change automatic updates")),
  });
  const off = useMutation({
    mutationFn: () => del("/updates/github"),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["updates"] });
      onDisconnected?.();
      toast.success("GitHub disconnected", { description: "Update will ask for a token again. You can also delete the token on GitHub." });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't disconnect")),
  });
  return (
    <div className="space-y-4 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
        <p className="min-w-0 flex-1">
          Connected to <a href={`https://github.com/${link.repo}`} target="_blank" rel="noreferrer" className="font-mono font-medium hover:underline">{link.repo}</a>
          {link.tokenHint ? <span className="text-muted-foreground"> · token {link.tokenHint}</span> : null}
        </p>
        <PendingButton size="sm" variant="ghost" className="text-muted-foreground" pending={off.isPending} onClick={() => off.mutate()}>Disconnect</PendingButton>
      </div>
      {link.run ? <LastRun run={link.run} /> : null}
      <p className="text-xs text-muted-foreground">
        Update needs only <span className="font-medium">Actions</span> on this token. Contents and Workflows were for adding the Update Workloop action once; you can remove them from the token on GitHub.
      </p>
      <div className="flex items-start gap-3 border-t pt-4">
        <div className="min-w-0 flex-1">
          <p className="font-medium">Install new releases automatically</p>
          <p className="text-muted-foreground">Once a day, Workloop installs the newest release if there is one. Off by default. Needs the daily job (CRON_SECRET on Vercel).</p>
        </div>
        <Switch checked={link.autoUpdate} disabled={auto.isPending} aria-busy={auto.isPending || undefined} onCheckedChange={(v) => auto.mutate(v)} aria-label="Install new releases automatically" />
      </div>
    </div>
  );
}

function LastRun({ run }: { run: UpdateRun }) {
  const label =
    run.status === "completed" ? (run.conclusion === "success" ? "finished" : `didn't finish (${run.conclusion ?? "unknown"})`) : run.status === "in_progress" ? "running" : "waiting to start";
  return (
    <p className="text-muted-foreground">
      Last update{run.version ? ` to ${run.version}` : ""}: {label}.{" "}
      {run.url ? (
        <a href={run.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary hover:underline">
          See it on GitHub <ExternalLink className="size-3" />
        </a>
      ) : null}
    </p>
  );
}

type Phase = "starting" | "merging" | "deploying" | "done" | "failed" | "slow" | "cancelled";

/**
 * Update, from the banner or Settings: one side panel that connects GitHub first if it isn't
 * yet (token, then the missing update action is added), then starts the update and follows it
 * until the new version is live.
 */
export function UpdatePanel({ open, onOpenChange, version }: { open: boolean; onOpenChange: (o: boolean) => void; version: string | null }) {
  const link = useUpdateLink();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-xl" data-testid="update-panel">
        <div className="border-b p-5 pr-12">
          <SheetTitle className="text-base">Update Workloop{version ? ` to ${version}` : ""}</SheetTitle>
          <SheetDescription className="mt-1.5 text-[13px]">
            {link.data && !link.data.connected
              ? "Connect your Workloop repository on GitHub once. Then this and every later update installs with one click."
              : "You can close this panel; the update carries on. Your team keeps working on the current version until the new one is live."}
          </SheetDescription>
        </div>
        <div className="p-5">
          {link.isLoading ? (
            <Skeleton className="h-40 rounded-lg" />
          ) : !link.data ? (
            <p className="text-sm text-muted-foreground">{errorText(link.error, "Couldn't load this")}</p>
          ) : link.data.connected ? (
            <InstallProgress open={open} version={version} running={link.data.run} onClose={() => onOpenChange(false)} />
          ) : (
            <div className="space-y-5">
              <ConnectForm link={link.data} version={version} />
              <p className="border-t pt-4 text-xs text-muted-foreground">
                Not on GitHub and Vercel, or rather do it yourself?{" "}
                <a href={MANUAL_UPDATE_DOCS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary hover:underline">
                  Update by hand <ExternalLink className="size-3" />
                </a>
              </p>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

/** Starts the update and follows it: GitHub merges the release, then the new deploy goes live and the page reloads. */
function InstallProgress({ open, version, running, onClose }: { open: boolean; version: string | null; running: UpdateRun | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  // This update is already running (the panel was closed, or another admin started it): follow it, don't start it again.
  const following = !!(running && running.version === version && running.startedAt && running.status !== "completed");
  const [startedAt, setStartedAt] = useState<number | null>(() => (following && running?.startedAt ? new Date(running.startedAt).getTime() : null));
  const started = useRef(false);
  const start = useMutation({
    mutationFn: () => post<{ run: UpdateRun; current: string }>("/updates/install", { version }),
    onSuccess: () => {
      setStartedAt(Date.now());
      void qc.invalidateQueries({ queryKey: sk.updateLink });
    },
    onError: (e) => {
      // The saved token stopped working: the server forgot it, so the panel asks for a new one.
      if (e instanceof ApiClientError && (e.details as { reconnect?: boolean } | undefined)?.reconnect) {
        toast.error("GitHub didn't accept the saved token", { description: "It may have expired or been deleted. Paste a new token to carry on with the update." });
        void qc.invalidateQueries({ queryKey: sk.updateLink });
        return;
      }
      setError(errorText(e, "Couldn't start the update"));
    },
  });
  const [cancelled, setCancelled] = useState(false);
  const cancel = useMutation({
    mutationFn: () => del("/updates/install"),
    onSuccess: () => {
      setCancelled(true);
      void qc.invalidateQueries({ queryKey: sk.updateLink });
      toast.success("Update cancelled", { description: "Nothing changed. You can update again whenever you like." });
    },
    // Too late (GitHub already merged it) or GitHub refused: say why and keep following the update.
    onError: (e) => toast.error(errorText(e, "Couldn't cancel the update")),
  });
  useEffect(() => {
    if (open && version && !started.current) {
      started.current = true;
      setError(null);
      if (!following) start.mutate();
    }
    if (!open) started.current = false;
  }, [open, version, start, following]);

  const poll = useQuery({
    queryKey: ["updates", "install", startedAt],
    queryFn: ({ signal }) => get<{ run: UpdateRun | null; current: string }>("/updates/install", signal),
    enabled: open && !!startedAt && !cancelled,
    refetchInterval: (q) => (q.state.data?.current === version ? false : 5000),
  });
  const run = poll.data?.run ?? start.data?.run ?? null;
  const live = poll.data?.current === version;
  // Time since the start, measured when each status check returns (no clock reads while rendering).
  const minutes = startedAt && poll.dataUpdatedAt ? (poll.dataUpdatedAt - startedAt) / 60_000 : 0;
  const phase: Phase = cancelled
    ? "cancelled"
    : error
      ? "failed"
      : live
        ? "done"
        : run?.status === "completed"
          ? run.conclusion === "success"
            ? minutes > 12
              ? "slow"
              : "deploying"
            : "failed"
          : startedAt
            ? "merging"
            : "starting";

  return (
    <div className="space-y-4">
      <ol className="space-y-3 text-sm">
        <Step state={phase === "starting" ? "now" : "done"} failed={phase === "failed" && !startedAt}>Start the update on GitHub</Step>
        <Step state={phase === "merging" ? "now" : ["deploying", "done", "slow"].includes(phase) ? "done" : "todo"} failed={phase === "failed" && !!startedAt}>
          Merge the release into your repository
        </Step>
        <Step state={phase === "deploying" || phase === "slow" ? "now" : phase === "done" ? "done" : "todo"}>Build and deploy (database changes run here)</Step>
      </ol>
      {phase === "failed" ? (
        <p className="rounded-lg bg-red-500/[0.07] p-3 text-sm text-red-800 dark:text-red-200">
          {error ?? "The update workflow didn't finish. Nothing changed for your team. Open the run on GitHub to see why."}
        </p>
      ) : null}
      {phase === "cancelled" ? (
        <p className="rounded-lg bg-muted p-3 text-sm">
          Update cancelled. Nothing changed: your repository and your team&apos;s Workloop are as they were. Press Update now to try again later.
        </p>
      ) : null}
      {phase === "slow" ? (
        <p className="rounded-lg bg-muted p-3 text-sm">
          This is taking longer than usual. If you changed Workloop&apos;s code, GitHub may have opened a pull request named &quot;Update Workloop to {version}&quot; instead of merging: merge it to finish. Otherwise check the deploy in Vercel.
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2 border-t pt-4">
        {run?.url ? (
          <Button variant="ghost" asChild>
            <a href={run.url} target="_blank" rel="noreferrer">See it on GitHub <ExternalLink /></a>
          </Button>
        ) : null}
        {/* One button: it can cancel while GitHub merges; once Vercel is deploying it can't, so it says so and greys out. */}
        {phase === "merging" || phase === "deploying" || phase === "slow" ? (
          <PendingButton
            variant="ghost"
            className="text-muted-foreground"
            pending={cancel.isPending}
            disabled={phase !== "merging"}
            onClick={() => cancel.mutate()}
          >
            {phase === "merging" ? "Cancel update" : "Can’t cancel now"}
          </PendingButton>
        ) : null}
        {phase === "done" ? (
          <Button onClick={() => window.location.reload()}><RotateCw /> Reload Workloop</Button>
        ) : (
          <Button variant="outline" onClick={onClose}>Close</Button>
        )}
      </div>
    </div>
  );
}

function Step({ state, failed, children }: { state: "todo" | "now" | "done"; failed?: boolean; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-2.5">
      {failed ? (
        <XCircle className="size-4 text-red-600" />
      ) : state === "done" ? (
        <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
      ) : state === "now" ? (
        <Loader2 className="size-4 animate-spin text-muted-foreground" />
      ) : (
        <span className="size-4 rounded-full border" />
      )}
      <span className={state === "todo" && !failed ? "text-muted-foreground" : ""}>{children}</span>
    </li>
  );
}
