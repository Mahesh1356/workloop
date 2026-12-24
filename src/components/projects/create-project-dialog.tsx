"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorText } from "@/lib/client/action-toast";
import { ChevronRight, Globe, Kanban, Lock, Zap } from "lucide-react";
import type { CreateDialogProps } from "@/components/app/shell/create-dialogs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ButtonSpinner } from "@/components/common/pending-button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { post } from "@/lib/client/api";
import { qk, useMe, usePeople, useProjects } from "@/lib/client/hooks";
import { projectKey, suggestKey } from "@/lib/shared/schemas";
import type { Row } from "@/lib/client/types";
import { cn } from "@/lib/utils";
import { DEFAULT_POINT_SCALE, PROJECT_COLORS, parsePointScale } from "./constants";
import { ChoiceCards, PersonPicker } from "./form-bits";
import { IconColorPicker } from "./pickers";

export const METHOD_OPTIONS = [
  {
    value: "scrum" as const,
    title: "Scrum",
    description: "Plan work in time-boxed sprints with a backlog, story points and burndown.",
    icon: <Zap />,
  },
  {
    value: "kanban" as const,
    title: "Kanban",
    description: "A continuous flow board. Limit work in progress, no sprints needed.",
    icon: <Kanban />,
  },
];

export const VISIBILITY_OPTIONS = [
  { value: "workspace" as const, title: "Workspace", description: "Every member of the workspace can see and join it. Guests can't.", icon: <Globe /> },
  { value: "private" as const, title: "Private", description: "Only people and teams you add can see it.", icon: <Lock /> },
];

export function CreateProjectDialog({ open, onOpenChange, defaults }: CreateDialogProps) {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: me } = useMe();
  const { data: people = [] } = usePeople();
  const { data: projects = [] } = useProjects();

  const [name, setName] = useState(typeof defaults?.name === "string" ? defaults.name : "");
  const [keyInput, setKeyInput] = useState<string | null>(null); // null = follow the name
  const [description, setDescription] = useState("");
  const [look, setLook] = useState<{ icon: string | null; color: string | null }>({ icon: "rocket", color: PROJECT_COLORS[0] });
  const [method, setMethod] = useState<"scrum" | "kanban">(defaults?.method === "kanban" ? "kanban" : "scrum");
  const [visibility, setVisibility] = useState<"workspace" | "private">("workspace");
  const [leadId, setLeadId] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<"points" | "none">("points");
  const [sprintDays, setSprintDays] = useState<string>("");
  const [scaleText, setScaleText] = useState<string>("");
  const [touched, setTouched] = useState(false);

  const wsDays = me?.workspace.default_sprint_days ?? 14;
  const wsScale = me?.workspace.default_point_scale?.length ? me.workspace.default_point_scale : DEFAULT_POINT_SCALE;
  const key = keyInput ?? (name.trim() ? suggestKey(name) : "");
  const keyCheck = projectKey.safeParse(key);
  const taken = useMemo(() => projects.some((p) => p.key === key.toUpperCase()), [projects, key]);
  const keyError = !key ? (touched ? "Enter a key" : null) : !keyCheck.success ? keyCheck.error.issues[0]?.message : taken ? "Already used by another project" : null;
  const days = sprintDays === "" ? wsDays : Number(sprintDays);
  const daysError = !Number.isInteger(days) || days < 1 || days > 60 ? "1 to 60 days" : null;
  const scale = scaleText === "" ? wsScale : parsePointScale(scaleText);
  const scaleError = scale ? null : "Whole numbers, separated by commas, no repeats";
  const lead = leadId ?? me?.user.user_id ?? null;
  const assignable = people.filter((p) => p.workspace_role !== "guest");

  const create = useMutation({
    mutationFn: () =>
      post<{ project: Row<"projects"> }>("/projects", {
        name: name.trim(),
        key,
        description: description.trim() || null,
        icon: look.icon,
        color: look.color,
        visibility,
        method,
        estimate_type: estimate,
        sprint_days: days,
        point_scale: scale ?? undefined,
        lead_id: lead,
      }),
    onSuccess: async ({ project }) => {
      await qc.invalidateQueries({ queryKey: qk.projects });
      toast.success(`${project.name} is ready`, { description: `Tickets will be numbered ${project.key}-1, ${project.key}-2…` });
      onOpenChange(false);
      // Opened from another screen (for example a form's ticket settings): hand the project back instead of leaving.
      const onCreated = defaults?.onCreated as ((p: { id: string; key: string; name: string }) => void) | undefined;
      if (onCreated) onCreated(project);
      else router.push(`/p/${project.key}/board`);
    },
    onError: (e) => toast.error(errorText(e, "Couldn't create the project")),
  });

  const canSubmit = name.trim().length > 0 && !keyError && !!key && !daysError && !scaleError && !create.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] gap-0 overflow-y-auto p-0 sm:max-w-2xl">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setTouched(true);
            if (canSubmit) create.mutate();
          }}
        >
          <DialogHeader className="border-b px-5 py-4">
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>Projects hold tickets, boards and sprints for one team or product.</DialogDescription>
          </DialogHeader>

          <div className="space-y-5 px-5 py-5">
            <div className="flex items-start gap-3">
              <IconColorPicker icon={look.icon} color={look.color} label={key || name} onChange={setLook} />
              <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-[minmax(0,1fr)_8.5rem]">
                <div className="space-y-1.5">
                  <Label htmlFor="np-name">Name</Label>
                  <Input
                    id="np-name"
                    autoFocus
                    value={name}
                    maxLength={120}
                    placeholder="e.g. Mobile app"
                    onChange={(e) => setName(e.target.value)}
                    aria-invalid={touched && !name.trim()}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="np-key">Ticket key</Label>
                  <Input
                    id="np-key"
                    value={key}
                    maxLength={6}
                    placeholder="WL"
                    className="font-mono tracking-wider uppercase"
                    onChange={(e) => setKeyInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                    aria-invalid={!!keyError}
                    aria-describedby="np-key-hint"
                  />
                </div>
                <p id="np-key-hint" className={cn("-mt-1 text-xs sm:col-span-2", keyError ? "text-destructive" : "text-muted-foreground")}>
                  {keyError ?? (key ? <>Tickets will look like <span className="font-mono font-medium text-foreground">{key}-12</span></> : "2–6 letters or digits, used in ticket IDs")}
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="np-desc">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea id="np-desc" value={description} maxLength={5000} rows={2} placeholder="What is this project about?" onChange={(e) => setDescription(e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label>How does this team work?</Label>
              <ChoiceCards name="Method" value={method} onChange={setMethod} options={METHOD_OPTIONS} />
            </div>

            <div className="space-y-2">
              <Label>Who can see it?</Label>
              <ChoiceCards name="Visibility" value={visibility} onChange={setVisibility} options={VISIBILITY_OPTIONS} />
            </div>

            <Collapsible>
              <CollapsibleTrigger className="group flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
                <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90" />
                Lead, estimates and sprint length
              </CollapsibleTrigger>
              <CollapsibleContent className="mt-3 grid gap-4 rounded-lg border bg-muted/30 p-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>Project lead</Label>
                  <PersonPicker people={assignable} value={lead} onChange={setLeadId} />
                </div>
                <div className="space-y-1.5">
                  <Label>Estimates</Label>
                  <Select value={estimate} onValueChange={(v) => setEstimate(v as "points" | "none")}>
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="points">Story points</SelectItem>
                      <SelectItem value="none">No estimates</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {method === "scrum" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="np-days">Sprint length (days)</Label>
                    <Input id="np-days" inputMode="numeric" value={sprintDays} placeholder={String(wsDays)} onChange={(e) => setSprintDays(e.target.value.replace(/\D/g, ""))} aria-invalid={!!daysError} />
                    {daysError ? <p className="text-xs text-destructive">{daysError}</p> : null}
                  </div>
                ) : null}
                {estimate === "points" ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="np-scale">Point scale</Label>
                    <Input id="np-scale" value={scaleText} placeholder={wsScale.join(", ")} onChange={(e) => setScaleText(e.target.value)} aria-invalid={!!scaleError} />
                    {scaleError ? <p className="text-xs text-destructive">{scaleError}</p> : null}
                  </div>
                ) : null}
              </CollapsibleContent>
            </Collapsible>
          </div>

          <DialogFooter className="gap-2 border-t bg-muted/30 px-5 py-3">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!canSubmit}>
              {create.isPending ? <ButtonSpinner /> : null} Create project
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
