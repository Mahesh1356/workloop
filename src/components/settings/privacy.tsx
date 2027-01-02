"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BarChart3, Eye, Send, ShieldCheck, ShieldOff } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingDot } from "@/components/common/pending";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { get, patch } from "@/lib/client/api";
import { invalidateKeys, qk } from "@/lib/client/hooks";
import { Section, SettingsPage } from "./settings-nav";
import { sk } from "./hooks";

type UsageStats = { enabled: boolean; lastSent: string | null; preview: unknown };

const usageKey = [...sk.settings, "usage-stats"] as const;

const NEVER_SENT = [
  "Ticket, doc and comment text, or form answers",
  "Names, emails or anything that identifies a person",
  "Project names, ticket keys or any ids",
  "AI prompts or answers, and error messages",
  "Your server's address or IP address",
];

/** Settings → Privacy (admins): the workspace switch for anonymous usage statistics (WL-55). */
export function PrivacySettings() {
  const qc = useQueryClient();
  const [preview, setPreview] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: usageKey, queryFn: ({ signal }) => get<UsageStats>("/settings/usage-stats", signal) });
  const save = useMutation({
    mutationFn: (enabled: boolean) => patch<UsageStats>("/settings/usage-stats", { enabled }),
    onSuccess: (r) => {
      invalidateKeys(qc, usageKey, qk.me);
      toast.success(r.enabled ? "Usage statistics are on" : "Usage statistics are off", {
        description: r.enabled ? undefined : "Nothing more is counted or sent, and waiting counts were deleted.",
      });
    },
    onError: () => toast.error("Couldn't change this. Try again."),
  });

  return (
    <SettingsPage title="Privacy" description="What your workspace shares with the Workloop team.">
      <Section icon={<BarChart3 />} tone="orange" title="Anonymous usage statistics" description="Helps the Workloop team see which features are used, so we know what to improve.">
        {isLoading || !data ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : (
          <div className="space-y-3 py-4">
            <div className="rounded-xl border bg-background p-4">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 gap-3">
                  <span className="wl-tile mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg [--tint:var(--tone-blue)]">
                    <Send className="size-4" />
                  </span>
                  <div className="min-w-0">
                    <label htmlFor="privacy-usage" className="text-sm font-medium">
                      Share anonymous usage statistics
                    </label>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                      Once a day, Workloop sends counts such as &ldquo;the board was opened 40 times&rdquo; and how many people were active. It applies to the
                      whole workspace, on web and on the phone app.
                    </p>
                    <p className={data.enabled ? "mt-2 text-xs font-medium text-success" : "mt-2 text-xs text-muted-foreground"}>
                      {data.enabled ? (data.lastSent ? `On · last sent ${data.lastSent}` : "On · nothing sent yet") : "Off · nothing is counted or sent"}
                    </p>
                  </div>
                </div>
                <span className="flex shrink-0 items-center gap-2">
                  <PendingDot show={save.isPending} />
                  <Switch
                    id="privacy-usage"
                    checked={data.enabled}
                    disabled={save.isPending}
                    aria-busy={save.isPending || undefined}
                    onCheckedChange={(v) => save.mutate(v)}
                  />
                </span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3">
                <Button variant="outline" size="sm" onClick={() => setPreview(true)} disabled={!data.preview}>
                  <Eye /> See what is sent
                </Button>
                <a
                  className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  href="https://workloop.seozial.com/privacy"
                  target="_blank"
                  rel="noreferrer"
                >
                  Privacy policy
                </a>
              </div>
            </div>

            <div className="rounded-xl border bg-background p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <span className="wl-tile flex size-7 shrink-0 items-center justify-center rounded-lg [--tint:var(--tone-red)]"><ShieldOff className="size-3.5" /></span> Never sent
              </p>
              <ul className="mt-2 grid gap-1.5 text-xs text-muted-foreground">
                {NEVER_SENT.map((t) => (
                  <li key={t} className="flex items-start gap-2">
                    <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-success" /> {t}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Section>

      <Sheet open={preview} onOpenChange={setPreview}>
        <SheetContent className="w-full sm:max-w-xl">
          <SheetHeader>
            <SheetTitle>What is sent</SheetTitle>
            <SheetDescription>Today&apos;s report so far, exactly as it would be sent. It goes out once a day for the day before.</SheetDescription>
          </SheetHeader>
          <pre className="mx-4 mb-4 min-h-0 flex-1 overflow-auto rounded-lg border bg-muted/40 p-3 text-2xs leading-relaxed">
            {JSON.stringify(data?.preview ?? null, null, 2)}
          </pre>
        </SheetContent>
      </Sheet>
    </SettingsPage>
  );
}
