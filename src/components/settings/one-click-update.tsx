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
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { del, get, patch, post, put } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import { sk, useUpdateLink, type UpdateLink, type UpdateRun } from "./hooks";
import { Section } from "./settings-nav";

/** Settings › Updates: connect GitHub once so Update works with one click. */
export function OneClickSection() {
  const { data, isLoading, error } = useUpdateLink();
  return (
    <Section
      title="One-click updates"
      description="Connect your Workloop repository on GitHub once. Then Update installs a release from here, and Vercel deploys it."
    >
      <div className="py-4">
        {isLoading ? <Skeleton className="h-24 rounded-lg" /> : error || !data ? <p className="text-sm text-muted-foreground">{errorText(error, "Couldn't load this")}</p> : data.connected ? <Connected link={data} /> : <ConnectForm link={data} />}
      </div>
    </Section>
  );
}

function ConnectForm({ link }: { link: UpdateLink }) {
  const qc = useQueryClient();
  const [token, setToken] = useState("");
  const [repo, setRepo] = useState(link.repo ?? link.detectedRepo ?? "");
  const connect = useMutation({
    mutationFn: () => put<UpdateLink>("/updates/github", { token, repo: repo.trim() || null }),
    onSuccess: (d) => {
      qc.setQueryData(sk.updateLink, d);
      void qc.invalidateQueries({ queryKey: sk.updates });
      setToken("");
      toast.success("GitHub connected", { description: `Update now installs releases in ${d.repo}.` });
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
          (the form opens with <strong>Actions: Read and write</strong> already chosen). Under <strong>Repository access</strong>, pick <strong>Only select repositories</strong> and choose your Workloop repository, then <strong>Generate token</strong>.
        </li>
        <li>Paste the token here. Workloop checks it, keeps it encrypted and never shows it again.</li>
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
      <div className="flex justify-end">
        <PendingButton type="submit" size="sm" disabled={!token.trim() || !repo.trim()} pending={connect.isPending}>
          <GitBranch /> Connect GitHub
        </PendingButton>
      </div>
      <p className="text-xs text-muted-foreground">
        The token can only start and read GitHub Actions in that one repository. It can&apos;t change your code itself; the &quot;Update Workloop&quot; workflow that ships with Workloop does the merge.
      </p>
    </form>
  );
}

function Connected({ link }: { link: UpdateLink }) {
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
      toast.success("GitHub disconnected", { description: "Updates use the manual steps again. You can also delete the token on GitHub." });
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

type Phase = "starting" | "merging" | "deploying" | "done" | "failed" | "slow";

/** Starts the update and follows it: GitHub merges the release, then the new deploy goes live and the page reloads. */
export function InstallDialog({ open, onOpenChange, version }: { open: boolean; onOpenChange: (o: boolean) => void; version: string | null }) {
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const started = useRef(false);
  const start = useMutation({
    mutationFn: () => post<{ run: UpdateRun; current: string }>("/updates/install", { version }),
    onSuccess: () => {
      setStartedAt(Date.now());
      void qc.invalidateQueries({ queryKey: sk.updateLink });
    },
    onError: (e) => setError(errorText(e, "Couldn't start the update")),
  });
  useEffect(() => {
    if (open && version && !started.current) {
      started.current = true;
      setError(null);
      start.mutate();
    }
    if (!open) started.current = false;
  }, [open, version, start]);

  const poll = useQuery({
    queryKey: ["updates", "install", startedAt],
    queryFn: ({ signal }) => get<{ run: UpdateRun | null; current: string }>("/updates/install", signal),
    enabled: open && !!startedAt,
    refetchInterval: (q) => (q.state.data?.current === version ? false : 5000),
  });
  const run = poll.data?.run ?? start.data?.run ?? null;
  const live = poll.data?.current === version;
  // Time since the start, measured when each status check returns (no clock reads while rendering).
  const minutes = startedAt && poll.dataUpdatedAt ? (poll.dataUpdatedAt - startedAt) / 60_000 : 0;
  const phase: Phase = error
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Updating Workloop{version ? ` to ${version}` : ""}</DialogTitle>
          <DialogDescription>You can close this window; the update carries on. Your team keeps working on the current version until the new one is live.</DialogDescription>
        </DialogHeader>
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
        {phase === "slow" ? (
          <p className="rounded-lg bg-muted p-3 text-sm">
            This is taking longer than usual. If you changed Workloop&apos;s code, GitHub may have opened a pull request named &quot;Update Workloop to {version}&quot; instead of merging: merge it to finish. Otherwise check the deploy in Vercel.
          </p>
        ) : null}
        <DialogFooter>
          {run?.url ? (
            <Button variant="ghost" asChild>
              <a href={run.url} target="_blank" rel="noreferrer">See it on GitHub <ExternalLink /></a>
            </Button>
          ) : null}
          {phase === "done" ? (
            <Button onClick={() => window.location.reload()}><RotateCw /> Reload Workloop</Button>
          ) : (
            <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
