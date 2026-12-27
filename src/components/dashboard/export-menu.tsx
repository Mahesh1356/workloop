"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ButtonSpinner } from "@/components/common/pending-button";
import { mergeFilters, type AnalyticsFilter } from "@/lib/shared/analytics-filter";
import { canUseWidget, isPageCard, widgetDef, type DashboardWidget } from "@/lib/shared/dashboard-widgets";

/** The file name the server sent, or a fallback. */
function fileNameFrom(res: Response, fallback: string) {
  const cd = res.headers.get("Content-Disposition") ?? "";
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (star) return decodeURIComponent(star[1]!);
  const plain = /filename="([^"]+)"/i.exec(cd);
  return plain ? plain[1]! : fallback;
}

/** Download one widget's numbers as CSV (WL-23): the same filters as on screen. */
export async function downloadWidgetCsv(w: DashboardWidget, filter: AnalyticsFilter, title: string) {
  const res = await fetch("/api/v1/analytics/export", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ kind: w.kind, filter, group: w.group, title }),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    throw new Error(j?.error?.message ?? "Couldn't export");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: fileNameFrom(res, `${title}.csv`) });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Export button for a dashboard: pick a widget, get its CSV. Only shown to people with
 * "Export analytics"; widgets they can't see aren't listed.
 */
export function ExportMenu({ widgets, filter, perms }: { widgets: DashboardWidget[]; filter: AnalyticsFilter; perms: readonly string[] }) {
  const [busy, setBusy] = useState<string | null>(null);
  const items = widgets.filter((w) => !isPageCard(w.kind) && widgetDef(w.kind) && canUseWidget(w.kind, perms));
  if (!items.length) return null;
  const run = async (w: DashboardWidget) => {
    const title = w.title || widgetDef(w.kind)?.label || w.kind;
    setBusy(w.id);
    try {
      await downloadWidgetCsv(w, mergeFilters(filter, w.filter), title);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't export");
    } finally {
      setBusy(null);
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" disabled={!!busy}>{busy ? <ButtonSpinner /> : <Download />} Export</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Download a widget as CSV, with its filters</DropdownMenuLabel>
        {items.map((w) => (
          <DropdownMenuItem key={w.id} onSelect={() => void run(w)} data-testid={`export-${w.kind}`}>
            <Download /> <span className="truncate">{w.title || widgetDef(w.kind)?.label || w.kind}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
