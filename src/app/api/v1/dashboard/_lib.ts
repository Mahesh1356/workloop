import "server-only";
import { z } from "zod";
import { badRequest } from "@/lib/api/errors";

const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/** Shared dashboard filters: project id, person id, date range (inclusive, YYYY-MM-DD). */
export const filters = z.object({
  project: z.uuid().optional(),
  person: z.uuid().optional(),
  from: plainDate.optional(),
  to: plainDate.optional(),
});
export type Filters = z.infer<typeof filters>;

export function rangeArgs(f: Pick<Filters, "from" | "to">) {
  if (f.from && f.to && f.from > f.to) throw badRequest("The start date must be before the end date");
  return { p_from: f.from ?? undefined, p_to: f.to ?? undefined };
}
