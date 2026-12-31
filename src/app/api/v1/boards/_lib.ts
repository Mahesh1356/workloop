import { z } from "zod";
import type { Db } from "@/lib/server/supabase";
import { badRequest } from "@/lib/api/errors";
import { compileWql, wqlContext } from "@/lib/server/wql";
import { MAX_COLUMNS } from "@/lib/shared/combined-board";

export const BOARD_COLS = "id,owner_id,project_id,name,wql,columns,swimlane,version,created_at,updated_at";
export const MAX_BOARDS = 50;

const columns = z
  .array(z.object({ name: z.string().trim().min(1, "Name each column").max(40), statuses: z.array(z.string().trim().min(1).max(60)).max(40) }).strict())
  .min(1)
  .max(MAX_COLUMNS)
  .nullable();

export const createBody = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(80),
    wql: z.string().max(2000).default(""),
    project_id: z.uuid().nullable().default(null),
    columns: columns.default(null),
    swimlane: z.enum(["none", "project", "assignee"]).default("none"),
  })
  .strict();

export const patchBody = z
  .object({
    version: z.number().int(),
    name: z.string().trim().min(1, "Enter a name").max(80).optional(),
    wql: z.string().max(2000).optional(),
    project_id: z.uuid().nullable().optional(),
    columns: columns.optional(),
    swimlane: z.enum(["none", "project", "assignee"]).optional(),
  })
  .strict();

export const sharesBody = z.object({
  everyone: z.boolean().default(false),
  teams: z.array(z.uuid()).max(50).default([]),
  people: z.array(z.uuid()).max(200).default([]),
});
export type Shares = z.infer<typeof sharesBody>;

/** A board's query has to be a valid ticket query (not docs or forms). */
export async function checkBoardWql(db: Db, userId: string, wql: string) {
  const compiled = await compileWql(db, wql, await wqlContext(db, userId));
  if (compiled.kind !== "ticket") throw badRequest("A board shows tickets. Remove kind = doc or kind = form.", { field: "wql" });
  return compiled;
}

/** The home project has to be one I can see. */
export async function checkProject(db: Db, id: string | null | undefined) {
  if (!id) return;
  const { data, error } = await db.from("projects").select("id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw badRequest("Project not found", { field: "project_id" });
}

export async function sharesOf(db: Db, ids: string[]): Promise<Map<string, Shares>> {
  const out = new Map<string, Shares>(ids.map((id) => [id, { everyone: false, teams: [], people: [] }]));
  if (!ids.length) return out;
  const { data, error } = await db.from("board_shares").select("board_id,target,target_id").in("board_id", ids);
  if (error) throw error;
  for (const r of data ?? []) {
    const s = out.get(r.board_id)!;
    if (r.target === "everyone") s.everyone = true;
    else if (r.target === "team") s.teams.push(r.target_id!);
    else s.people.push(r.target_id!);
  }
  return out;
}
