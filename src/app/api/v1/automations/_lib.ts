import "server-only";
import { after } from "next/server";
import { z } from "zod";
import { badRequest, fromDbError, notFound } from "@/lib/api/errors";
import type { Db } from "@/lib/server/supabase";

export const idParam = z.object({ id: z.uuid() });

/** Run what a change queued right after the answer (cheap when nothing is due). */
export function kickAutomations() {
  try {
    after(() =>
      import("@/lib/server/automations/engine")
        .then((m) => m.flushAutomations())
        .catch((e) => console.error("[automations] flush failed:", e)),
    );
  } catch {
    /* outside a request scope (tests) */
  }
}

/** A ticket by key (WL-12) or id that the caller can see, in this project. */
export async function findTicket(db: Db, projectId: string, ref: string): Promise<{ id: string; key: string }> {
  const isId = /^[0-9a-f-]{36}$/i.test(ref);
  const q = db.from("work_item_list").select("id,key,project_id").is("deleted_at", null);
  const r = await (isId ? q.eq("id", ref) : q.eq("key", ref.trim().toUpperCase())).maybeSingle();
  if (r.error) throw fromDbError(r.error);
  if (!r.data) throw notFound("Ticket not found");
  if (r.data.project_id !== projectId) throw badRequest("That ticket is in another project. A flow only works on its own project's tickets.");
  return { id: r.data.id, key: r.data.key ?? ref };
}

export const RUN_COLS = "id,rule_id,project_id,item_id,status,current_node,wait_kind,wait_until,attempts,error,source,started_by,created_at,started_at,finished_at";
