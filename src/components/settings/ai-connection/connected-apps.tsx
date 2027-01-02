"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Link2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonSpinner } from "@/components/common/pending-button";
import { errorText } from "@/lib/client/action-toast";
import { del, get } from "@/lib/client/api";
import { relativeTime } from "@/lib/shared/dates";
import { cn } from "@/lib/utils";
import { BrandTile, type Brand } from "@/components/integrations/brand-logo";
import { Section } from "../settings-nav";

export type ConnectedApp = { id: string; app_name: string; redirect_host: string; scopes: ("read" | "write" | "delete")[]; created_at: string; last_used_at: string | null };
export const appsKey = ["profile", "apps"] as const;

export function useConnectedApps() {
  return useQuery({ queryKey: appsKey, queryFn: ({ signal }) => get<{ apps: ConnectedApp[] }>("/profile/apps", signal) });
}

/** Which logo goes with an app that signed in, from the name it gave. */
export function brandForApp(name: string): Brand {
  const n = name.toLowerCase();
  if (n.includes("claude code")) return "claude_code";
  if (n.includes("claude")) return "claude";
  if (n.includes("codex")) return "codex";
  if (n.includes("chatgpt") || n.includes("openai")) return "chatgpt";
  if (n.includes("cursor") || n.includes("grok")) return "cursor";
  if (n.includes("antigravity")) return "antigravity";
  if (n.includes("visual studio code") || n.includes("vs code") || n.includes("vscode")) return "vscode";
  return "mcp";
}

/** Profile › Connected apps: AI apps that signed in with Workloop, each with Remove. */
export function ConnectedAppsSection() {
  return (
    <Section
      id="connected-apps"
      icon={<Link2 />}
      tone="blue"
      title="Connected apps"
      description="AI apps such as Claude and ChatGPT that you allowed with “Sign in with Workloop”. Remove one and it stops at once."
    >
      <ConnectedAppsList />
    </Section>
  );
}

/** Your apps that signed in with Workloop, each with Remove. With `brand`, only that app's. */
export function ConnectedAppsList({ brand, empty }: { brand?: Brand; empty?: React.ReactNode }) {
  const qc = useQueryClient();
  const q = useConnectedApps();
  const [confirm, setConfirm] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const remove = useMutation({
    mutationFn: (id: string) => del(`/profile/apps/${id}`),
    onMutate: (id) => setRemoving(id),
    onSuccess: () => toast.success("App removed. It can't reach Workloop any more."),
    onError: (e) => toast.error(errorText(e, "Couldn't remove the app")),
    onSettled: () => { setRemoving(null); void qc.invalidateQueries({ queryKey: appsKey }); },
  });
  const apps = (q.data?.apps ?? []).filter((a) => !brand || brandForApp(a.app_name) === brand);
  return (
    <>
      {q.isPending ? (
        <Skeleton className="my-4 h-14 rounded-lg" />
      ) : (
        <ul className="divide-y" aria-label="Connected apps">
          {apps.map((a) => (
            <li key={a.id} className={cn("flex items-center gap-3 py-3", removing === a.id && "opacity-60")}>
              <BrandTile brand={brandForApp(a.app_name)} className="size-9" />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 text-ui font-medium">
                  <span className="truncate">{a.app_name}</span>
                  {a.scopes.map((s) => (
                    <Badge key={s} variant="outline" className="h-4 px-1.5 text-3xs font-normal capitalize">{s}</Badge>
                  ))}
                </p>
                <p className="text-xs text-muted-foreground sm:truncate">
                  {a.redirect_host} · connected {relativeTime(a.created_at)} · {a.last_used_at ? `used ${relativeTime(a.last_used_at)}` : "not used yet"}
                </p>
              </div>
              {confirm === a.id ? (
                <div role="alert" className="flex shrink-0 items-center gap-1.5">
                  <span className="hidden text-xs text-muted-foreground sm:inline">Stops at once.</span>
                  <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>Cancel</Button>
                  <Button size="sm" variant="destructive" onClick={() => { setConfirm(null); remove.mutate(a.id); }} aria-label={`Yes, remove ${a.app_name}`}>Remove</Button>
                </div>
              ) : (
                <Button size="sm" variant="ghost" className="text-muted-foreground" disabled={removing === a.id} onClick={() => setConfirm(a.id)} aria-label={`Remove ${a.app_name}`}>
                  {removing === a.id ? <ButtonSpinner /> : <Trash2 />} Remove
                </Button>
              )}
            </li>
          ))}
          {!apps.length ? <li className="py-4 text-ui text-muted-foreground">{empty ?? "No apps yet. Add Workloop in Claude or ChatGPT and sign in there; the app shows up here."}</li> : null}
        </ul>
      )}
    </>
  );
}

/* ----------------------------------------------------------------------------
 * AI apps as cards, with the setup in a side panel
 * ------------------------------------------------------------------------- */

