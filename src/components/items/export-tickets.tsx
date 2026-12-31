"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { get } from "@/lib/client/api";
import { downloadText } from "@/lib/client/download";
import { toCsv } from "@/lib/shared/analytics-csv";
import { listTable, myWorkTable, type CsvTicket, type MyWorkCsvRow, type TicketCsvColumn, type TicketNames } from "@/lib/shared/tickets-csv";
import { usePriorityList } from "@/components/common/priorities";
import { usePeople } from "@/lib/client/hooks";
import { filtersToQuery } from "./hooks";
import type { ItemFilters, ItemRow, ProjectMeta } from "./types";

/** At most this many tickets in one file; the List view pages through the API to get them. */
export const EXPORT_MAX = 5000;
const PAGE = 1000;
const today = () => new Date().toISOString().slice(0, 10);

function useNames(meta?: ProjectMeta): TicketNames {
  const { data: people } = usePeople();
  const { data: priorities } = usePriorityList();
  return {
    type: (id) => meta?.types.find((t) => t.id === id)?.name,
    status: (id) => meta?.statuses.find((s) => s.id === id)?.name,
    priority: (id) => (id ? priorities?.find((p) => p.id === id)?.name : undefined),
    person: (id) => people?.find((p) => p.user_id === id)?.display_name ?? undefined,
    label: (id) => meta?.labels.find((l) => l.id === id)?.name,
    component: (id) => meta?.components?.find((c) => c.id === id)?.name,
    sprint: (id) => (id ? meta?.sprints.find((s) => s.id === id)?.name : undefined),
    milestone: (id) => (id ? meta?.milestones.find((s) => s.id === id)?.name : undefined),
  };
}

/** WL-33: List view › Export. Same filters and sort as the screen, the columns shown on screen. */
export function ExportListButton({ projectKey, filters, columns, meta }: { projectKey: string; filters: ItemFilters; columns: TicketCsvColumn[]; meta?: ProjectMeta }) {
  const names = useNames(meta);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const rows: ItemRow[] = [];
      let total = Infinity;
      while (rows.length < Math.min(total, EXPORT_MAX)) {
        const page = await get<{ items: ItemRow[]; total: number }>(`/projects/${projectKey}/items${filtersToQuery({ ...filters, limit: PAGE, offset: rows.length })}`);
        total = page.total;
        rows.push(...page.items);
        if (page.items.length === 0) break;
      }
      if (rows.length === 0) return void toast("No tickets to export with these filters.");
      downloadText(toCsv(listTable(rows.slice(0, EXPORT_MAX) as CsvTicket[], columns, names)), `${projectKey} tickets ${today()}.csv`);
      if (total > EXPORT_MAX) toast(`Exported the first ${EXPORT_MAX.toLocaleString()} of ${total.toLocaleString()} tickets. Add a filter to get the rest.`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Couldn't export the tickets.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button variant="outline" size="sm" onClick={run} disabled={busy} aria-label="Export tickets as CSV" data-testid="export-tickets">
      <Download />
      <span className="hidden sm:inline">{busy ? "Exporting…" : "Export"}</span>
    </Button>
  );
}

/** WL-33: My work › a list card › Export. The rows already loaded and filtered on screen. */
export function ExportMyWorkButton({ rows, title }: { rows: MyWorkCsvRow[]; title: string }) {
  const names = useNames();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={`Export ${title} as CSV`}
      title="Export as CSV"
      disabled={rows.length === 0}
      onClick={() => downloadText(toCsv(myWorkTable(rows, names)), `${title} ${today()}.csv`)}
    >
      <Download />
    </Button>
  );
}
