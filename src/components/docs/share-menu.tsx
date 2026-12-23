"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { PendingDot } from "@/components/common/pending";
import { Check, Copy, Globe, Link2, RefreshCw, Share2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ButtonSpinner } from "@/components/common/pending-button";
import { del, post } from "@/lib/client/api";
import { docKeys } from "./hooks";
import type { DocDetail } from "./types";

const EXPIRY = [
  { value: "never", label: "Never expires", days: 0 },
  { value: "1", label: "Expires in 1 day", days: 1 },
  { value: "7", label: "Expires in 7 days", days: 7 },
  { value: "30", label: "Expires in 30 days", days: 30 },
];

const storeKey = (docId: string) => `wl-public-url:${docId}`;
/** The URL is shown once by the API (only its hash is stored); keep it for this browser session. */
function readUrl(docId: string) {
  try {
    return sessionStorage.getItem(storeKey(docId));
  } catch {
    return null;
  }
}
function writeUrl(docId: string, url: string | null) {
  try {
    if (url) sessionStorage.setItem(storeKey(docId), url);
    else sessionStorage.removeItem(storeKey(docId));
  } catch {
    /* ignore */
  }
}

function expiryFrom(v: string) {
  const d = EXPIRY.find((e) => e.value === v)?.days ?? 0;
  return d ? new Date(Date.now() + d * 86_400_000).toISOString() : null;
}

/** Share menu: copy the page link for teammates; space admins turn a public read-only link on or off. */
export function ShareMenu({ detail }: { detail: DocDetail }) {
  const qc = useQueryClient();
  const docId = detail.doc.id;
  const isAdmin = detail.my_role === "admin";
  const pub = detail.public;
  const [url, setUrl] = useState<string | null>(() => (typeof window === "undefined" ? null : readUrl(docId)));
  const [expiry, setExpiry] = useState("never");
  const [copied, setCopied] = useState<"internal" | "public" | null>(null);
  const on = pub.enabled && !pub.expired;
  const refresh = () => qc.invalidateQueries({ queryKey: docKeys.doc(docId) });

  const copy = async (text: string, which: "internal" | "public", quiet = false) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(which);
      setTimeout(() => setCopied(null), 1500);
      return true;
    } catch {
      if (!quiet) toast.error("Couldn't copy. Select the link and copy it by hand.");
      return false;
    }
  };

  const enable = useMutation({
    mutationFn: (v: { keepToken?: boolean; expiry: string }) =>
      post<{ url: string | null; expires_at: string | null }>(`/docs/${docId}/public`, { expires_at: expiryFrom(v.expiry), keep_token: v.keepToken }),
    onSuccess: (r) => {
      if (r.url) {
        setUrl(r.url);
        writeUrl(docId, r.url);
        const url = r.url;
        void copy(url, "public", true).then((ok) =>
          toast.success(ok ? "Public link copied" : "Public link is on", { description: "Anyone with the link can read this page." }),
        );
      }
      void refresh();
      void qc.invalidateQueries({ queryKey: docKeys.space(detail.doc.space_id) });
    },
    onError: (e) => toast.error(errorText(e, "Couldn't turn on the public link")),
  });
  const disable = useMutation({
    mutationFn: () => del(`/docs/${docId}/public`),
    onSuccess: () => {
      setUrl(null);
      writeUrl(docId, null);
      void refresh();
      void qc.invalidateQueries({ queryKey: docKeys.space(detail.doc.space_id) });
      toast.success("Public link turned off");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't turn off the public link")),
  });

  const internal = typeof window !== "undefined" ? `${window.location.origin}/docs/${detail.doc.space_id}/${docId}` : "";
  const busy = enable.isPending || disable.isPending;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={on ? "secondary" : "ghost"} size="sm" className="h-8 gap-1.5" aria-label="Share">
          {on ? <Globe className="size-4 text-primary" /> : <Share2 className="size-4" />}
          <span className="hidden sm:inline">Share</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[22rem] max-w-[calc(100vw-1rem)] p-0">
        <div className="space-y-3 p-4">
          <div>
            <div className="text-sm font-medium">Share with your team</div>
            <p className="text-xs text-muted-foreground">People with access to this space can open this link.</p>
          </div>
          <Button variant="outline" size="sm" className="w-full justify-start" onClick={() => copy(internal, "internal")}>
            {copied === "internal" ? <Check className="text-emerald-600" /> : <Link2 />} {copied === "internal" ? "Copied" : "Copy page link"}
          </Button>
        </div>
        <div className="space-y-3 border-t bg-muted/30 p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-sm font-medium"><Globe className="size-3.5" /> Public link</div>
              <p className="text-xs text-muted-foreground">
                {isAdmin ? "Anyone with the link can read this page, without signing in." : "Only space admins can publish a public link."}
              </p>
            </div>
            <PendingDot show={busy} className="mt-1" />
            <Switch
              aria-busy={busy || undefined}
              checked={on}
              disabled={!isAdmin || busy || !!detail.doc.deleted_at}
              onCheckedChange={(v) => (v ? enable.mutate({ expiry }) : disable.mutate())}
              aria-label="Public link"
            />
          </div>
          {pub.enabled && pub.expired ? <p className="text-xs text-amber-700 dark:text-amber-300">The last public link expired. Turn it on again for a new one.</p> : null}
          {on && isAdmin ? (
            <div className="space-y-2">
              {url ? (
                <div className="flex items-center gap-1.5">
                  <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="h-8 min-w-0 flex-1 truncate rounded-md border bg-background px-2 font-mono text-xs" aria-label="Public link" />
                  <Button size="sm" className="h-8" onClick={() => copy(url, "public")}>
                    {copied === "public" ? <Check /> : <Copy />} {copied === "public" ? "Copied" : "Copy"}
                  </Button>
                </div>
              ) : (
                <p className="rounded-md border border-dashed bg-background px-2.5 py-2 text-xs text-muted-foreground">
                  For safety the link is only shown when it&apos;s created. Make a new link to copy it again; the old one stops working.
                </p>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  value={expiry}
                  onValueChange={(v) => {
                    setExpiry(v);
                    enable.mutate({ keepToken: true, expiry: v });
                  }}
                >
                  <SelectTrigger size="sm" className="h-8 flex-1 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {EXPIRY.map((e) => <SelectItem key={e.value} value={e.value}>{e.label}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Button variant="outline" size="sm" className="h-8 text-xs" onClick={() => enable.mutate({ expiry })} disabled={busy}>
                  {enable.isPending ? <ButtonSpinner /> : <RefreshCw />} New link
                </Button>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {pub.expires_at ? `Works until ${format(new Date(pub.expires_at), "PPp")}.` : "Works until you turn it off."}
              </p>
            </div>
          ) : null}
        </div>
      </PopoverContent>
    </Popover>
  );
}
