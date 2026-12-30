"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { get, patch } from "@/lib/client/api";
import { errorText } from "@/lib/client/action-toast";
import { Section, SettingsPage } from "./settings-nav";

type TelemetryStatus = {
  enabled: boolean;
  killSwitch: boolean;
  installationId: string | null;
  lastSentDay: string | null;
  attempts: number;
  preview: Record<string, unknown>;
};

/** Settings > Privacy & telemetry (admins). Off by default; exact payload shown. */
export function TelemetrySettings() {
  const qc = useQueryClient();
  const { data } = useQuery({
    queryKey: ["settings-telemetry"],
    queryFn: () => get<TelemetryStatus>("/settings/telemetry"),
  });
  const save = useMutation({
    mutationFn: (enabled: boolean) => patch<TelemetryStatus>("/settings/telemetry", { enabled }),
    onSuccess: (next) => {
      qc.setQueryData(["settings-telemetry"], next);
      toast.success(next.enabled ? "Anonymous usage statistics on" : "Anonymous usage statistics off");
    },
    onError: (e) => toast.error(errorText(e, "Couldn't save")),
  });

  return (
    <SettingsPage title="Privacy & telemetry" description="What this install shares, and the exact data involved.">
      <Section
        title="Share anonymous usage statistics"
        description="Off by default. When on, this install sends one summary a day: a random install ID, version, deployment type, member count and feature counts (tickets created, board views, MCP requests…). Never ticket titles, comments, docs, form answers, AI prompts, names, emails, keys or tokens."
      >
        {!data ? (
          <Skeleton className="my-4 h-24 w-full" />
        ) : (
          <div className="space-y-4 py-4">
            <label className="flex items-center justify-between gap-4">
              <span className="text-sm">
                <span className="font-medium">{data.killSwitch ? "Disabled by server setting" : data.enabled ? "On" : "Off"}</span>
                <span className="block text-xs text-muted-foreground">
                  {data.killSwitch
                    ? "WORKLOOP_TELEMETRY_DISABLED is set on this server, so nothing is sent regardless of this switch."
                    : data.lastSentDay
                      ? `Last sent ${data.lastSentDay}.`
                      : "Nothing has been sent yet."}
                </span>
              </span>
              <Switch
                checked={data.enabled && !data.killSwitch}
                disabled={data.killSwitch || save.isPending}
                onCheckedChange={(v) => save.mutate(v === true)}
                aria-label="Share anonymous usage statistics"
              />
            </label>
            <div>
              <p className="mb-1.5 text-xs font-medium text-muted-foreground">Exact payload preview (today&apos;s counts)</p>
              <pre className="overflow-x-auto rounded-lg bg-muted/50 p-3 font-mono text-xs leading-relaxed">
                {JSON.stringify(data.preview, null, 2)}
              </pre>
            </div>
          </div>
        )}
      </Section>
    </SettingsPage>
  );
}
