"use client";

import { useEffect, useState } from "react";
import { ClipboardList, ListFilter, OctagonAlert, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { PRIORITY_META, PriorityIcon, TypeIcon } from "@/components/common/item-meta";
import { UserAvatar } from "@/components/common/user-avatar";
import { cn } from "@/lib/utils";
import type { Enum } from "@/lib/client/types";
import { FORM_TINT } from "@/components/forms/fill-fields";
import { emptyFilters, type BoardFilters, type ComponentMeta, type LabelMeta, type PersonMini, type TypeMeta } from "./types";

const PRIORITIES: Enum<"priority">[] = ["urgent", "high", "medium", "low", "none"];

function toggle<T>(list: T[], v: T): T[] {
  return list.includes(v) ? list.filter((x) => x !== v) : [...list, v];
}

export function activeFilterCount(f: BoardFilters) {
  return f.assignees.length + f.labels.length + (f.components?.length ?? 0) + f.priorities.length + f.types.length + (f.blocked ? 1 : 0) + (f.fromForm ? 1 : 0) + (f.q.trim() ? 1 : 0);
}

/** Quick filters: search, assignee avatars, type/priority/label menu, only blocked. */
export function QuickFilters({
  value,
  onChange,
  people,
  types,
  labels,
  components,
  className,
}: {
  value: BoardFilters;
  onChange: (f: BoardFilters) => void;
  people: PersonMini[];
  types: TypeMeta[];
  labels: LabelMeta[];
  /** Leave out to hide the Component filter (combined boards). */
  components?: ComponentMeta[];
  className?: string;
}) {
  const [q, setQ] = useState(value.q);
  useEffect(() => {
    if (q === value.q) return;
    const t = setTimeout(() => onChange({ ...value, q }), 250);
    return () => clearTimeout(t);
  }, [q, value, onChange]);

  const picked = value.components ?? [];
  const menuCount = value.labels.length + picked.length + value.priorities.length + value.types.length;
  const any = activeFilterCount(value) > 0;
  const visibleTypes = types.filter((t) => !t.hidden && t.level !== "epic");

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <div className="relative w-full sm:w-56">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search tickets"
          aria-label="Search tickets"
          className="h-8 pl-8 text-ui"
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setQ("");
              onChange({ ...value, q: "" });
            }
          }}
        />
      </div>

      <div className="-mx-1 flex min-w-0 flex-1 items-center gap-2 overflow-x-auto px-1 pb-0.5 sm:flex-none sm:overflow-visible">
        {people.length ? (
          <div className="flex items-center" role="group" aria-label="Filter by assignee">
            {people.slice(0, 8).map((p, i) => {
              const on = value.assignees.includes(p.user_id);
              return (
                <Tooltip key={p.user_id}>
                  <TooltipTrigger asChild>
                    <button
                      type="button"
                      aria-pressed={on}
                      aria-label={`Only ${p.display_name}`}
                      onClick={() => onChange({ ...value, assignees: toggle(value.assignees, p.user_id) })}
                      className={cn(
                        "relative rounded-full ring-2 ring-background transition-transform hover:z-10 hover:-translate-y-0.5 focus-visible:z-10 focus-visible:outline-none focus-visible:ring-ring",
                        i > 0 && "-ml-1.5",
                        on && "z-10 ring-primary",
                      )}
                    >
                      <UserAvatar user={p} size="sm" className={cn(!on && value.assignees.length > 0 && "opacity-50")} />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent>{p.display_name}</TooltipContent>
                </Tooltip>
              );
            })}
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  aria-pressed={value.assignees.includes("none")}
                  aria-label="Only unassigned"
                  onClick={() => onChange({ ...value, assignees: toggle(value.assignees, "none") })}
                  className={cn(
                    "-ml-1.5 rounded-full bg-background ring-2 ring-background focus-visible:outline-none focus-visible:ring-ring",
                    value.assignees.includes("none") && "ring-primary",
                  )}
                >
                  <UserAvatar user={null} size="sm" />
                </button>
              </TooltipTrigger>
              <TooltipContent>Unassigned</TooltipContent>
            </Tooltip>
          </div>
        ) : null}

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className={cn("h-8 shrink-0 gap-1.5", menuCount > 0 && "border-primary/40 text-primary")}>
              <ListFilter className="size-3.5" />
              Filters
              {menuCount ? <span className="rounded bg-primary/10 px-1 text-2xs tabular-nums">{menuCount}</span> : null}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-52">
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Type{value.types.length ? ` (${value.types.length})` : ""}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {visibleTypes.map((t) => (
                  <DropdownMenuCheckboxItem
                    key={t.id}
                    checked={value.types.includes(t.id)}
                    onSelect={(e) => e.preventDefault()}
                    onCheckedChange={() => onChange({ ...value, types: toggle(value.types, t.id) })}
                  >
                    <TypeIcon icon={t.icon} color={t.color} />
                    {t.name}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Priority{value.priorities.length ? ` (${value.priorities.length})` : ""}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {PRIORITIES.map((p) => (
                  <DropdownMenuCheckboxItem
                    key={p}
                    checked={value.priorities.includes(p)}
                    onSelect={(e) => e.preventDefault()}
                    onCheckedChange={() => onChange({ ...value, priorities: toggle(value.priorities, p) })}
                  >
                    <PriorityIcon priority={p} className="size-3.5" />
                    {PRIORITY_META[p].label}
                  </DropdownMenuCheckboxItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Label{value.labels.length ? ` (${value.labels.length})` : ""}</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                {labels.length ? (
                  labels.map((l) => (
                    <DropdownMenuCheckboxItem
                      key={l.id}
                      checked={value.labels.includes(l.id)}
                      onSelect={(e) => e.preventDefault()}
                      onCheckedChange={() => onChange({ ...value, labels: toggle(value.labels, l.id) })}
                    >
                      <span className="size-2 rounded-full" style={{ background: l.color }} />
                      {l.name}
                    </DropdownMenuCheckboxItem>
                  ))
                ) : (
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">No labels yet</DropdownMenuLabel>
                )}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {components ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>Component{picked.length ? ` (${picked.length})` : ""}</DropdownMenuSubTrigger>
                <DropdownMenuSubContent className="max-h-72 overflow-y-auto">
                  {components.length ? (
                    components.map((c) => (
                      <DropdownMenuCheckboxItem
                        key={c.id}
                        checked={picked.includes(c.id)}
                        onSelect={(e) => e.preventDefault()}
                        onCheckedChange={() => onChange({ ...value, components: toggle(picked, c.id) })}
                      >
                        {c.name}
                      </DropdownMenuCheckboxItem>
                    ))
                  ) : (
                    <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">No components yet</DropdownMenuLabel>
                  )}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : null}
            {menuCount ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuCheckboxItem checked={false} onCheckedChange={() => onChange({ ...value, types: [], priorities: [], labels: [], components: [] })}>
                  Clear these filters
                </DropdownMenuCheckboxItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="outline"
          size="sm"
          aria-pressed={value.blocked}
          onClick={() => onChange({ ...value, blocked: !value.blocked })}
          className={cn("h-8 shrink-0 gap-1.5", value.blocked && "tint [--tint:var(--destructive)]")}
        >
          <OctagonAlert className="size-3.5" />
          Only blocked
        </Button>

        <Button
          variant="outline"
          size="sm"
          aria-pressed={!!value.fromForm}
          onClick={() => onChange({ ...value, fromForm: !value.fromForm })}
          className={cn("h-8 shrink-0 gap-1.5", value.fromForm && `tint ${FORM_TINT}`)}
        >
          <ClipboardList className="size-3.5" />
          From forms
        </Button>

        {any ? (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 shrink-0 gap-1 text-muted-foreground"
            onClick={() => {
              setQ("");
              onChange(emptyFilters);
            }}
          >
            <X className="size-3.5" /> Clear
          </Button>
        ) : null}
      </div>
    </div>
  );
}
