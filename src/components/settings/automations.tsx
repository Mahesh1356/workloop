"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Bot, Database, ScrollText, Workflow } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { PendingDot } from "@/components/common/pending";
import { ApiClientError, get, patch } from "@/lib/client/api";
import { Section, SettingsPage } from "./settings-nav";

type AutoSettings = { automations_enabled: boolean; automations_ai_can_enable: boolean; automation_log_days: number; version: number };
type Patch = Partial<Omit<AutoSettings, "version">>;

const key = ["settings", "automations"] as const;

function Row({ icon, title, hint, children }: { icon: React.ReactNode; title: string; hint: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-4">
      <div className="flex min-w-0 gap-3">
        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground [&_svg]:size-4">{icon}</span>
        <div className="min-w-0">
          <div className="text-sm font-medium">{title}</div>
          <div className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{hint}</div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">{children}</div>
    </div>
  );
}

/** Settings › Automations (admins): the workspace switch, "Let AI turn flows on" and how long run logs are kept. */
export function AutomationSettings() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: ({ signal }) => get<{ settings: AutoSettings }>("/admin/automations", signal).then((r) => r.settings) });
  const save = useMutation({
    mutationFn: (p: Patch) => patch<{ settings: AutoSettings }>("/admin/automations", { ...p, version: data?.version }),
    onSuccess: (r) => {
      qc.setQueryData(key, r.settings);
      toast.success("Saved");
    },
    onError: (e) => {
      if (e instanceof ApiClientError && e.code === "version_conflict") void qc.invalidateQueries({ queryKey: key });
      toast.error(e instanceof ApiClientError ? e.message : "Couldn't save. Try again.");
    },
  });
  const [days, setDays] = useState("");
  const [seen, setSeen] = useState<number | null>(null);
  // Show the saved value whenever a new one arrives (adjusting state during render, not in an effect).
  if (data && data.automation_log_days !== seen) {
    setSeen(data.automation_log_days);
    setDays(String(data.automation_log_days));
  }
  const daysNum = Number(days);
  const daysOk = Number.isInteger(daysNum) && daysNum >= 1 && daysNum <= 3650;

  return (
    <SettingsPage title="Automations" description="Flows that act on tickets by themselves. Each project makes its own flows in its Automations tab.">
      <Section icon={<Workflow />} tone="green" title="Workspace">
        {isLoading || !data ? (
          <div className="space-y-3 py-4">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : (
          <div className="divide-y">
            <Row icon={<Workflow />} title="Run automations" hint="Turn this off to pause every flow in every project. Nothing is lost, and flows pick up new events again when you turn it back on.">
              <PendingDot show={save.isPending && save.variables?.automations_enabled !== undefined} />
              <Switch checked={data.automations_enabled} onCheckedChange={(v) => save.mutate({ automations_enabled: v })} aria-label="Run automations" />
            </Row>
            <Row
              icon={<Bot />}
              title="Let AI turn flows on"
              hint={
                <>
                  Flows made or changed by someone&rsquo;s own Claude or ChatGPT are always saved switched off. With this on, their AI can also turn a flow on, but only
                  for people who can manage automations in that project. Only a person can change this switch.
                </>
              }
            >
              <PendingDot show={save.isPending && save.variables?.automations_ai_can_enable !== undefined} />
              <Switch checked={data.automations_ai_can_enable} onCheckedChange={(v) => save.mutate({ automations_ai_can_enable: v })} aria-label="Let AI turn flows on" />
            </Row>
          </div>
        )}
      </Section>
      <Section icon={<ScrollText />} tone="cyan" title="Run log" description="Every run keeps a step-by-step log, so people can see what a flow did and why.">
        {isLoading || !data ? (
          <Skeleton className="my-4 h-14 w-full" />
        ) : (
          <div className="space-y-3 py-4">
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (daysOk && daysNum !== data.automation_log_days) save.mutate({ automation_log_days: daysNum });
              }}
            >
              <label htmlFor="auto-log-days" className="text-sm">
                Keep run logs for
              </label>
              <Input id="auto-log-days" inputMode="numeric" className="h-8 w-20" value={days} onChange={(e) => setDays(e.target.value.replace(/[^0-9]/g, ""))} aria-invalid={!daysOk || undefined} />
              <span className="text-sm">days</span>
              <Button type="submit" size="sm" variant="outline" disabled={!daysOk || daysNum === data.automation_log_days || save.isPending}>
                Save
              </Button>
            </form>
            <p className="flex gap-2 text-xs leading-relaxed text-muted-foreground">
              <Database className="mt-0.5 size-3.5 shrink-0" />
              Logs are stored in your own database. Supabase&rsquo;s free plan includes 500 MB, so keeping logs for longer uses more of that space. 30 days suits most teams.
            </p>
          </div>
        )}
      </Section>
    </SettingsPage>
  );
}
