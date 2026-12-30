import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { forbidden } from "@/lib/api/errors";
import { resolveRange } from "@/lib/shared/analytics-filter";
import { todayUtc } from "@/lib/shared/dates";
import { analyticsTable, exportFileName, toCsv } from "@/lib/shared/analytics-csv";
import { FLOW_KINDS, filterArgs, queryBody } from "../_lib";

const exportBody = queryBody.extend({
  /** The widget's title, for the file name. */
  title: z.string().trim().max(120).optional(),
});

/**
 * WL-23: one dashboard widget as a CSV file, downloaded at once. It runs the same
 * query as the widget, so the same filters, project access and people permissions
 * apply. Needs "See the dashboard" and "Export analytics".
 */
export const POST = route({ usage: "analytics_exported", auth: "member", perm: "analytics.export", body: exportBody }, async ({ db, body }) => {
  const perms = must(await db.rpc("my_permissions")) as string[] | null;
  if (!(perms ?? []).includes("dashboard.view")) throw forbidden("Your role doesn't allow this");
  const flow = (FLOW_KINDS as readonly string[]).includes(body.kind);
  const limit = body.limit ?? 200;
  const data = flow
    ? must(await db.rpc("analytics_flow", { p_kind: body.kind, ...filterArgs(body.filter), p_limit: limit, p_group: body.group }))
    : must(await db.rpc("analytics_query", { p_kind: body.kind, ...filterArgs(body.filter), p_limit: limit }));
  const { from, to } = resolveRange(body.filter.range, todayUtc());
  const csv = toCsv(analyticsTable(body.kind, data, { group: body.group }));
  const name = exportFileName(body.title || body.kind, from, to);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "")}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
});
