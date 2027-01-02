"use client";

import { useRef, useState } from "react";
import { WorkspaceLogo, workspaceLogoUrl } from "@/components/brand/workloop-mark";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Building2, Calendar, CalendarDays, Hash, History, ImageIcon, ImagePlus, Timer, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonSpinner, PendingButton } from "@/components/common/pending-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { FieldRow } from "@/components/projects/form-bits";
import { parsePointScale } from "@/components/projects/constants";
import { errorText } from "@/lib/client/action-toast";
import { PendingDot } from "@/components/common/pending";
import { del, patch } from "@/lib/client/api";
import { qk } from "@/lib/client/hooks";
import { DATE_FORMATS, WEEKDAYS, sk, useWorkspaceSettings, type WorkspaceSettings } from "./hooks";
import { Section, SettingsPage } from "./settings-nav";
import { StorageHint } from "@/components/media/storage-meter";
import { putImage, shrinkImage } from "./image-upload";
import { formatSample } from "./format";
import { SiteAddressSection } from "./site-address";

export function GeneralSettings() {
  const { data } = useWorkspaceSettings();
  return (
    <SettingsPage title="General" description="Your workspace's name, look and defaults for new projects.">
      {data ? <GeneralForm key={data.version} s={data} /> : <FormSkeleton />}
      {data ? <SiteAddressSection key={`site-${data.version}`} s={data} /> : null}
      {data ? <HistorySection s={data} /> : null}
    </SettingsPage>
  );
}

export function useSaveSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<WorkspaceSettings> & { version: number }) => patch<{ settings: WorkspaceSettings }>("/settings", body),
    onSuccess: ({ settings }) => {
      qc.setQueryData(sk.settings, settings);
      void qc.invalidateQueries({ queryKey: qk.me });
    },
    onError: (e) => {
      toast.error(errorText(e, "Couldn't save settings"));
      void qc.invalidateQueries({ queryKey: sk.settings });
    },
  });
}

function GeneralForm({ s }: { s: WorkspaceSettings }) {
  const save = useSaveSettings();
  const [name, setName] = useState(s.name);
  const [weekStart, setWeekStart] = useState(String(s.week_start));
  const [dateFormat, setDateFormat] = useState(s.date_format);
  const [days, setDays] = useState(String(s.default_sprint_days));
  const [scaleText, setScaleText] = useState(s.default_point_scale.join(", "));

  const scale = parsePointScale(scaleText);
  const daysNum = Number(days);
  const daysOk = Number.isInteger(daysNum) && daysNum >= 1 && daysNum <= 60;
  const changes: Partial<WorkspaceSettings> = {};
  if (name.trim() !== s.name) changes.name = name.trim();
  if (Number(weekStart) !== s.week_start) changes.week_start = Number(weekStart);
  if (dateFormat !== s.date_format) changes.date_format = dateFormat;
  if (daysOk && daysNum !== s.default_sprint_days) changes.default_sprint_days = daysNum;
  if (scale && scale.join(",") !== s.default_point_scale.join(",")) changes.default_point_scale = scale;
  // Edited fields count as changes even while invalid, so Discard and the notice still work.
  const edited = days !== String(s.default_sprint_days) || scaleText.trim() !== s.default_point_scale.join(", ");
  const hasChanges = Object.keys(changes).length > 0;
  const dirty = hasChanges || edited;
  const valid = name.trim().length > 0 && daysOk && !!scale;

  const reset = () => {
    setName(s.name); setWeekStart(String(s.week_start)); setDateFormat(s.date_format); setDays(String(s.default_sprint_days)); setScaleText(s.default_point_scale.join(", "));
  };

  return (
    <form
      className="rounded-xl border bg-card"
      onSubmit={(e) => {
        e.preventDefault();
        if (hasChanges && valid) save.mutate({ version: s.version, ...changes }, { onSuccess: () => toast.success("Settings saved") });
      }}
    >
      <div className="divide-y px-4 md:px-5">
        <FieldRow icon={<Building2 />} tone="blue" label="Workspace name" hint="Shown in the sidebar, invites and emails." htmlFor="ws-name">
          <Input id="ws-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} aria-invalid={!name.trim()} className="sm:max-w-sm" />
        </FieldRow>
        <FieldRow icon={<ImageIcon />} tone="pink" label="Logo" hint="Shown in the sidebar and on the sign-in page. Until you upload one, the Workloop logo is used. A square PNG, JPG or WebP works best.">
          <LogoPicker s={s} />
        </FieldRow>
        <FieldRow icon={<CalendarDays />} tone="cyan" label="Week starts on" hint="Used by calendars, date pickers and sprint planning.">
          <Select value={weekStart} onValueChange={setWeekStart}>
            <SelectTrigger className="w-full sm:w-56"><SelectValue /></SelectTrigger>
            <SelectContent>
              {WEEKDAYS.map((d, i) => <SelectItem key={d} value={String(i)}>{d}</SelectItem>)}
            </SelectContent>
          </Select>
        </FieldRow>
        <FieldRow icon={<Calendar />} tone="violet" label="Date format" hint="The default for everyone. People can pick their own in Profile.">
          <Select value={dateFormat} onValueChange={setDateFormat}>
            <SelectTrigger className="w-full sm:w-72"><SelectValue /></SelectTrigger>
            <SelectContent>
              {DATE_FORMATS.map((f) => (
                <SelectItem key={f} value={f}>
                  <span>{formatSample(f)}</span> <span className="text-muted-foreground">· {f}</span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FieldRow>
        <FieldRow icon={<Timer />} tone="orange" label="Default sprint length" hint="New Scrum projects start with this." htmlFor="ws-days">
          <div className="flex items-center gap-2">
            <Input id="ws-days" inputMode="numeric" className="w-24" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} aria-invalid={!daysOk} />
            <span className="text-sm text-muted-foreground">days</span>
          </div>
          {!daysOk ? <p className="mt-1 text-xs text-destructive">Between 1 and 60 days</p> : null}
        </FieldRow>
        <FieldRow icon={<Hash />} tone="yellow" label="Default point scale" hint="Story point choices for new projects." htmlFor="ws-scale">
          <Input id="ws-scale" value={scaleText} onChange={(e) => setScaleText(e.target.value)} aria-invalid={!scale} className="sm:max-w-sm" />
          {!scale ? <p className="mt-1 text-xs text-destructive">Whole numbers separated by commas, no repeats</p> : null}
        </FieldRow>
      </div>
      <div className="flex items-center justify-end gap-2 rounded-b-xl border-t bg-muted/30 px-4 py-3 md:px-5">
        {dirty ? <span className="mr-auto text-xs text-muted-foreground">You have unsaved changes</span> : null}
        <Button type="button" variant="ghost" size="sm" disabled={!dirty || save.isPending} onClick={reset}>Discard</Button>
        <Button type="submit" size="sm" disabled={!hasChanges || !valid || save.isPending}>
          {save.isPending ? <ButtonSpinner /> : null} Save changes
        </Button>
      </div>
    </form>
  );
}

export function LogoPicker({ s, compact }: { s: Pick<WorkspaceSettings, "logo_path" | "name">; compact?: boolean }) {
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: sk.settings }), qc.invalidateQueries({ queryKey: qk.me })]);
  const upload = useMutation({
    mutationFn: async (file: File) => putImage("/workspace/logo", await shrinkImage(file, 256)),
    onSuccess: async () => { await refresh(); toast.success("Logo updated"); },
    onError: (e) => toast.error(errorText(e, "Couldn't upload the logo")),
  });
  const remove = useMutation({
    mutationFn: () => del("/workspace/logo"),
    onSuccess: async () => { await refresh(); toast.success("Logo removed"); },
    onError: (e) => toast.error(errorText(e, "Couldn't remove the logo")),
  });
  return (
    <div className="flex items-center gap-3">
      <WorkspaceLogo src={workspaceLogoUrl(s.logo_path)} size="lg" />
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) upload.mutate(f);
        }}
      />
      <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={upload.isPending}>
        {upload.isPending ? <ButtonSpinner /> : <ImagePlus />} {s.logo_path ? "Replace" : compact ? "Add logo" : "Upload logo"}
      </Button>
      {s.logo_path ? (
        <PendingButton type="button" variant="ghost" size="sm" className="text-muted-foreground" onClick={() => remove.mutate()} pending={remove.isPending}>
          <Trash2 /> <span className="sr-only sm:not-sr-only">Remove</span>
        </PendingButton>
      ) : null}
    </div>
  );
}

function HistorySection({ s }: { s: WorkspaceSettings }) {
  const save = useSaveSettings();
  const [confirmOff, setConfirmOff] = useState(false);
  const set = (on: boolean) =>
    save.mutate(
      { version: s.version, record_history: on },
      { onSuccess: () => toast.success(on ? "History is on again" : "History is off", { description: on ? "New changes will be recorded." : "New ticket and doc changes won't be recorded." }) },
    );
  return (
    <Section
      icon={<History />}
      tone="orange"
      title="History"
      description="The change history behind every ticket and doc, and the workspace activity log."
      badge={<StorageHint kind="activity-history" label="Uses storage" text="Uses database space: about 0.5–1 KB per recorded change. On Supabase Free (500 MB) a busy team can fill a noticeable share over months." />}
    >
      <div className="flex items-start justify-between gap-4 py-4">
        <div className="flex min-w-0 gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><History className="size-4" /></span>
          <div className="min-w-0">
            <label htmlFor="ws-history" className="text-sm font-medium">Record ticket and doc history</label>
            <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
              When off, new edits aren&apos;t recorded, so ticket history and the activity log stop growing. Turning this switch on or off, and every permission change (invites, roles, and who joins or leaves a team, project or docs space), are always recorded, with who did it and when. Past history is kept.
            </p>
          </div>
        </div>
        <span className="flex shrink-0 items-center gap-2">
          <PendingDot show={save.isPending} />
          <Switch id="ws-history" checked={s.record_history} disabled={save.isPending} aria-busy={save.isPending || undefined} onCheckedChange={(v) => (v ? set(true) : setConfirmOff(true))} />
        </span>
      </div>
      <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Stop recording history?</AlertDialogTitle>
            <AlertDialogDescription>
              New changes to tickets, docs, sprints and settings won&apos;t appear in history or the activity log until you turn this back on. Permission changes are still recorded. Existing history stays.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep recording</AlertDialogCancel>
            <AlertDialogAction onClick={() => set(false)}>Turn off</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  );
}

function FormSkeleton() {
  return (
    <div className="@container space-y-4 rounded-xl border p-5">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="grid gap-2 @2xl:grid-cols-[15rem_1fr] @2xl:gap-8">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-9 w-full max-w-sm" />
        </div>
      ))}
    </div>
  );
}
