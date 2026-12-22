"use client";

import { ExternalLink } from "lucide-react";
import { UPDATING_DOCS_URL } from "@/lib/shared/config";

/** How to run the "Update Workloop" action when WORKLOOP_DEPLOY_REPO isn't set. */
export function UpdateSteps({ version }: { version: string | null }) {
  return (
    <ol className="list-decimal space-y-2 pl-5 text-sm">
      <li>Open your Workloop repository on GitHub (the copy Vercel created when you deployed).</li>
      <li>Go to <strong>Actions</strong> → <strong>Update Workloop</strong> → <strong>Run workflow</strong>.</li>
      <li>Type the version{version ? <> (<code className="rounded bg-muted px-1 font-mono text-xs">{version}</code>)</> : null} and press <strong>Run workflow</strong>.</li>
      <li>Vercel builds and deploys the update. Database changes run during the build; if anything fails, nothing changes for your team.</li>
      <li className="text-muted-foreground">
        Tip: set <code className="rounded bg-muted px-1 font-mono text-xs">WORKLOOP_DEPLOY_REPO</code> (for example <code className="rounded bg-muted px-1 font-mono text-xs">acme/workloop</code>) in Vercel so the Update button opens the right page.{" "}
        <a href={UPDATING_DOCS_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-primary hover:underline dark:text-blue-300">Full guide <ExternalLink className="size-3" /></a>
      </li>
    </ol>
  );
}
