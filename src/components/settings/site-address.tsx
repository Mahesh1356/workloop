"use client";

import { useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Globe, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PendingButton } from "@/components/common/pending-button";
import { FieldRow } from "@/components/projects/form-bits";
import { isAdmin, useMe } from "@/lib/client/hooks";
import { useWorkspaceSettings, type WorkspaceSettings } from "./hooks";
import { useSaveSettings } from "./general";

const DISMISS_KEY = "workloop:site-address-dismissed";

const noop = () => () => {};

function readDismissed(): string | null {
  try {
    return sessionStorage.getItem(DISMISS_KEY);
  } catch {
    return null;
  }
}

function currentOrigin(): string | null {
  return typeof window === "undefined" ? null : window.location.origin;
}

/**
 * Shown to admins when Workloop is opened at an address other than the saved one, for example
 * after a move to a new domain. Only on hosts where the saved address is what links use (no
 * APP_URL, not Vercel): there, the address is never changed from a request on its own, only
 * when an admin who is on the new address confirms it.
 */
export function SiteAddressNotice() {
  const { data: me } = useMe();
  const origin = useSyncExternalStore(noop, currentOrigin, () => null);
  const stored = useSyncExternalStore(noop, readDismissed, () => null);
  const [dismissedNow, setDismissed] = useState<string | null>(null);
  const dismissed = dismissedNow ?? stored;
  const site = me?.site;
  const show = isAdmin(me) && !!site && !!origin && (site.source === "saved" || site.source === "none") && site.url !== origin && dismissed !== origin;
  const { data: s } = useWorkspaceSettings(show);
  const save = useSaveSettings();
  if (!show || !s) return null;
  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, origin!);
    } catch {
      /* ignore */
    }
    setDismissed(origin);
  };
  return (
    <div role="status" className="border-b bg-muted/60">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-ui md:px-4">
        <Globe className="size-4 shrink-0 text-muted-foreground" />
        <p className="min-w-0 flex-1">
          {site!.url ? (
            <>
              <span className="font-medium">Workloop is open at {origin}</span>, but invites and notifications link to {site!.url}.
            </>
          ) : (
            <span className="font-medium">Use {origin} for links in invites and notifications?</span>
          )}
        </p>
        <div className="flex items-center gap-1.5">
          <PendingButton
            size="xs"
            pending={save.isPending}
            onClick={() =>
              save.mutate({ version: s.version, site_url: origin }, { onSuccess: () => toast.success("Site address updated", { description: `Links now use ${origin}.` }) })
            }
          >
            Use this address
          </PendingButton>
          <Button size="xs" variant="ghost" className="text-muted-foreground" onClick={dismiss}>
            <span className="hidden sm:inline">Not now</span>
            <X className="sm:hidden" />
            <span className="sr-only sm:hidden">Not now</span>
          </Button>
        </div>
      </div>
    </div>
  );
}

const SOURCE_HINT: Record<string, string> = {
  env: "Set by APP_URL on the server. Change it there and redeploy.",
  vercel: "Vercel's production domain. It follows a custom domain you add in Vercel after the next deploy.",
  saved: "Saved when Workloop was set up. Used for links in invites, notifications and chat apps.",
  none: "Not set yet. Links use the address each request comes in on.",
};

/** Settings › General: where Workloop's links point. Editable when the host doesn't fix it. */
export function SiteAddressSection({ s }: { s: WorkspaceSettings }) {
  const { data: me } = useMe();
  const site = me?.site;
  const save = useSaveSettings();
  const origin = useSyncExternalStore(noop, currentOrigin, () => null);
  const [value, setValue] = useState(s.site_url ?? "");
  if (!site) return null;
  const fixed = site.source === "env" || site.source === "vercel";
  const dirty = value.trim() !== (s.site_url ?? "");
  return (
    <form
      className="rounded-xl border bg-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty) save.mutate({ version: s.version, site_url: value.trim() || null }, { onSuccess: () => toast.success("Site address saved") });
      }}
    >
      <div className="px-4 md:px-5">
        <FieldRow icon={<Globe />} tone="green" label="Site address" hint={SOURCE_HINT[site.source]} htmlFor="ws-site">
          {fixed ? (
            <p id="ws-site" className="py-1.5 font-mono text-sm">{site.url}</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Input id="ws-site" value={value} onChange={(e) => setValue(e.target.value)} placeholder="https://work.example.com" className="min-w-0 flex-1 font-mono" />
              {origin && origin !== value ? (
                <Button type="button" variant="outline" onClick={() => setValue(origin)}>Use this address</Button>
              ) : null}
            </div>
          )}
        </FieldRow>
        {site.url ? (
          <details className="group -mt-1 mb-3 rounded-lg border bg-muted/40 px-3 py-2 text-ui text-muted-foreground">
            <summary className="cursor-pointer font-medium text-foreground">Changed the address, or added a custom domain?</summary>
            <p className="mt-1.5">
              Links Workloop makes from now on use <span className="font-mono">{site.url}</span>: invites, emails, notifications, ticket and doc links, form links, flow webhook
              addresses and the AI connection address. Apps you set up earlier keep the address you gave them. The old address keeps working as long as your host still serves it
              (on Vercel, the <span className="font-mono">vercel.app</span> address does unless you set it to redirect), but it&apos;s best to update these to the new one:
            </p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
              <li>GitHub and Bitbucket webhooks (Integrations shows the new address to paste)</li>
              <li>Slack, Teams and Intercom apps (Settings › Chat apps shows the new request address; download the Teams package again)</li>
              <li>AI apps connected to Workloop: connect them again with the address on Settings › AI connection</li>
              <li>Other tools that call a flow&apos;s incoming webhook</li>
            </ul>
            <p className="mt-1.5">A webhook that gets a redirect usually doesn&apos;t follow it, so update those before turning on a redirect.</p>
          </details>
        ) : null}
      </div>
      {!fixed ? (
        <div className="flex justify-end gap-2 border-t px-4 py-3 md:px-5">
          <PendingButton type="submit" size="sm" disabled={!dirty} pending={save.isPending}>Save</PendingButton>
        </div>
      ) : null}
    </form>
  );
}
