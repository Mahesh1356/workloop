"use client";

import { Columns3, Layers, Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { COLOR_BY, COLS, GROUPS } from "./model";
import type { ColorBy, Prefs, TimelineGroup } from "./model";

export function DisplayMenu({ prefs, set, scrum }: { prefs: Prefs; set: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void; scrum: boolean }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" size="sm" className="h-8" aria-label="Display">
          <Columns3 /> <span className="hidden sm:inline">Display</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-4 p-3">
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Layers className="size-4" /> Group by
          </span>
          <Select value={prefs.groupBy} onValueChange={(v) => (set("groupBy", v as TimelineGroup), set("toggled", []))}>
            <SelectTrigger size="sm" className="w-32" aria-label="Group by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {GROUPS.filter((g) => !g.scrumOnly || scrum).map((g) => <SelectItem key={g.id} value={g.id}>{g.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="grid grid-cols-[1fr_auto] items-center gap-2 text-sm">
          <span className="flex items-center gap-2 text-muted-foreground">
            <Palette className="size-4" /> Colour by
          </span>
          <Select value={prefs.colorBy ?? "status"} onValueChange={(v) => set("colorBy", v as ColorBy)}>
            <SelectTrigger size="sm" className="w-32" aria-label="Colour by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COLOR_BY.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2.5 text-sm">
          <Toggle label="Dependencies" hint="Arrows between blocking tickets" checked={prefs.deps} onChange={(c) => set("deps", c)} />
          {scrum ? <Toggle label="Sprints" checked={prefs.sprints} onChange={(c) => set("sprints", c)} /> : null}
          <Toggle label="Milestones" checked={prefs.milestones} onChange={(c) => set("milestones", c)} />
          <Toggle label="Completed tickets" checked={prefs.filters.include_done !== false} onChange={(c) => set("filters", { ...prefs.filters, include_done: c ? undefined : false })} />
        </div>
        <div>
          <div className="mb-2 text-2xs font-semibold tracking-wider text-muted-foreground uppercase">Columns</div>
          <div className="flex flex-wrap gap-1.5">
            <span className="h-7 rounded-md border border-primary/30 bg-primary/10 px-2 text-xs leading-[26px] font-medium text-primary opacity-70" title="Always shown">Title</span>
            {COLS.map((c) => {
              const on = prefs.columns.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => set("columns", on ? prefs.columns.filter((x) => x !== c.id) : COLS.map((x) => x.id).filter((x) => x === c.id || prefs.columns.includes(x)))}
                  className={cn("h-7 rounded-md border px-2 text-xs transition-colors", on ? "border-primary/30 bg-primary/10 font-medium text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground")}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground sm:hidden">On a phone only the title is shown.</p>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (c: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-2">
      <span>
        {label}
        {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}
