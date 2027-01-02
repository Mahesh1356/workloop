"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight, Bell, BookmarkCheck, CalendarClock, FileInput, GitMerge, Hand, Hourglass, LayoutTemplate, ListChecks, Loader2, Rocket, Search, Siren,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { triggerLabel, type NodeType } from "@/lib/shared/automations/graph";
import { stepTypes } from "@/lib/shared/automations/templates";
import { TypeIcon } from "./canvas-parts";
import { useTemplates, useUseTemplate } from "./hooks";

/** Each gallery group's colour, a soft tint like the step icons. */
const CATEGORY: Record<string, { tint: string; icon: LucideIcon }> = {
  Reminders: { tint: "var(--tone-yellow)", icon: Bell },
  Tickets: { tint: "var(--tone-blue)", icon: ListChecks },
  Code: { tint: "var(--tone-pink)", icon: GitMerge },
  Planning: { tint: "var(--tone-cyan)", icon: CalendarClock },
  Approvals: { tint: "var(--tone-violet)", icon: Hand },
  Forms: { tint: "var(--tone-orange)", icon: FileInput },
  Saved: { tint: "var(--tone-green)", icon: BookmarkCheck },
};
/** A built-in template's own icon, so cards in one group still look different. */
const ICON: Record<string, LucideIcon> = {
  due_reminder: Bell,
  stale_nudge: Hourglass,
  pr_merged_done: GitMerge,
  subtasks_done_parent: ListChecks,
  urgent_bug: Siren,
  monday_unassigned: CalendarClock,
  sprint_close_move: Rocket,
  form_labels: FileInput,
  approval_before_done: Hand,
};

type Card = { id: string; name: string; description: string; category: string; trigger: string | null; chain: NodeType[]; saved?: boolean };

/**
 * The templates gallery: ready-made flows. Picking one copies it into the project as a
 * new flow that starts switched off, and opens it on the canvas to adjust.
 */
export function TemplatesDialog({
  open,
  onOpenChange,
  projectKey,
  onCreated,
  onPick,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  projectKey: string;
  onCreated?: (id: string) => void;
  /** Import mode: hand the picked template to the open flow instead of making a new flow. */
  onPick?: (template: string) => Promise<void>;
}) {
  const { data, isLoading } = useTemplates(open);
  const use = useUseTemplate(projectKey);
  const [picking, setPicking] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("All");

  const pick = async (template: string) => {
    setPicking(template);
    try {
      if (onPick) {
        await onPick(template);
        onOpenChange(false);
        return;
      }
      const r = await use.mutateAsync({ template });
      onOpenChange(false);
      onCreated?.(r.flow.id);
    } catch {
      // The mutation's toast already says what went wrong.
    } finally {
      setPicking(null);
    }
  };

  const cards: Card[] = useMemo(
    () => [
      ...(data?.built_in ?? []).map((t) => ({ id: t.key, name: t.name, description: t.description, category: t.category, trigger: t.trigger ?? null, chain: stepTypes(t.chain) })),
      ...(data?.saved ?? []).map((t) => ({ id: t.id, name: t.name, description: t.description || `${t.steps} steps`, category: "Saved", trigger: t.trigger ?? null, chain: stepTypes(t.chain), saved: true })),
    ],
    [data],
  );
  const cats = ["All", ...new Set(cards.map((c) => c.category))];
  const needle = q.trim().toLowerCase();
  const shown = cards.filter((c) => (cat === "All" || c.category === cat) && (!needle || `${c.name} ${c.description} ${c.category}`.toLowerCase().includes(needle)));
  const groups = new Map<string, Card[]>();
  for (const c of shown) groups.set(c.category, [...(groups.get(c.category) ?? []), c]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl">
        <DialogHeader className="gap-1 border-b px-6 pt-6 pb-4">
          <div className="flex items-center gap-3">
            <span className="wl-tile flex size-9 shrink-0 items-center justify-center rounded-lg [--tint:var(--tone-green)]"><LayoutTemplate className="size-4.5" /></span>
            <div className="min-w-0">
              <DialogTitle className="text-base">{onPick ? "Import a template" : "Start from a template"}</DialogTitle>
              <DialogDescription>
                {onPick
                  ? "Pick one to load its steps into this flow. Nothing is saved until you press Save, and Undo takes it back."
                  : "Pick one to copy it into this project. It starts switched off, so you can adjust it and try a dry run first."}
              </DialogDescription>
            </div>
          </div>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative sm:w-64">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates" className="h-8 pl-8" aria-label="Search templates" />
            </div>
            <ToggleGroup type="single" size="sm" variant="outline" value={cat} onValueChange={(v) => v && setCat(v)} className="flex-wrap justify-start" aria-label="Template group">
              {cats.map((c) => (
                <ToggleGroupItem key={c} value={c} className="h-8 px-2.5 text-xs data-[state=on]:bg-foreground data-[state=on]:text-background">
                  {c}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-6 py-5">
          {isLoading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36 rounded-xl" />)}
            </div>
          ) : !shown.length ? (
            <div className="flex flex-col items-center gap-2 py-14 text-center text-sm text-muted-foreground">
              <Search className="size-5" />
              No templates match. Try another word or group.
            </div>
          ) : (
            <div className="space-y-6">
              {[...groups.entries()].map(([name, list]) => (
                <section key={name} aria-label={name}>
                  <h3 className="mb-2.5 flex items-center gap-2 text-sm font-semibold">
                    {name === "Saved" ? "Saved by your team" : name}
                    <span className="text-xs font-normal text-muted-foreground tabular-nums">{list.length}</span>
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {list.map((t) => (
                      <TemplateCard key={t.id} t={t} busy={picking === t.id} disabled={!!picking} onClick={() => pick(t.id)} />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function TemplateCard({ t, busy, disabled, onClick }: { t: Card; busy: boolean; disabled: boolean; onClick: () => void }) {
  const look = CATEGORY[t.category] ?? CATEGORY.Saved;
  const Icon = ICON[t.id] ?? look.icon;
  const steps = t.chain.filter((c) => c !== "trigger");
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      style={{ ["--tint" as string]: look.tint }}
      className="group flex h-full flex-col gap-3 rounded-xl border bg-card p-4 text-left shadow-xs transition-all hover:-translate-y-px hover:border-[color:color-mix(in_oklab,var(--tint)_45%,var(--border))] hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60 motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      data-testid="template-card"
    >
      <span className="flex w-full items-start gap-3">
        <span className="wl-tile flex size-10 shrink-0 items-center justify-center rounded-xl">
          {busy ? <Loader2 className="size-5 animate-spin" /> : <Icon className="size-5" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold">{t.name}</span>
          </span>
          <span className="mt-1 line-clamp-2 block text-xs leading-relaxed text-muted-foreground">{t.description}</span>
        </span>
      </span>
      <span className="mt-auto flex w-full items-center gap-2 border-t pt-3">
        <span className="flex min-w-0 items-center">
          {t.chain.slice(0, 5).map((c, i) => (
            <span key={i} className="flex items-center">
              {i > 0 ? <span aria-hidden className="h-px w-2 bg-border" /> : null}
              <TypeIcon type={c} className="size-6 [&_svg]:size-3.5" />
            </span>
          ))}
          {t.chain.length > 5 ? <span className="ml-1.5 text-xs text-muted-foreground">+{t.chain.length - 5}</span> : null}
        </span>
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {t.trigger ? `When ${triggerLabel(t.trigger).toLowerCase()}` : null}
          {steps.length ? ` · ${steps.length} ${steps.length === 1 ? "step" : "steps"}` : null}
        </span>
        {t.saved ? <Badge variant="secondary" className="h-5 text-[10px]">Saved</Badge> : null}
        <span className="flex items-center gap-1 text-xs font-medium text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          Use <ArrowRight className="size-3.5" />
        </span>
      </span>
    </button>
  );
}
