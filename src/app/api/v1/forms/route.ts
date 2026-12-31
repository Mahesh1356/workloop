import { after } from "next/server";
import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { maybePurgeTrash } from "@/lib/server/trash";
import { emptyField } from "@/lib/shared/forms";
import { purgeDate } from "@/lib/shared/trash";
import { FORM_COLS, type FormRow } from "./_lib/forms";

const LIST_COLS = "id,title,description,access,access_project_id,access_project_ids,slug,accepting,ticket_enabled,ticket_project_id,response_count,last_response_at,created_by,created_at,updated_at,deleted_at,published_at";

/**
 * Forms the caller manages (made by them; admins see all) and forms shared
 * with them to fill. Row level security decides what's visible.
 */
export const GET = route({}, async ({ db, user }) => {
  const rows = must(await db.from("forms").select(LIST_COLS).order("updated_at", { ascending: false }).limit(500)) as unknown as (FormRow & { deleted_at: string | null })[];
  const admin = user.role === "owner" || user.role === "admin";
  const managed = rows.filter((f) => f.created_by === user.id || admin);
  // No-cron fallback: an admin whose list has a form past its time in the trash also clears old trash.
  if (admin && managed.some((f) => f.deleted_at && purgeDate(f.deleted_at) < new Date())) after(maybePurgeTrash);
  const shared = rows.filter((f) => !(f.created_by === user.id || admin) && !f.deleted_at);
  return { managed, shared };
});

const createBody = z.object({ title: z.string().trim().min(1).max(200).optional() });

/** New form with one short-text question, shared with workspace members until changed. */
export const POST = route({ usage: "form_created", body: createBody, perm: "forms.create" }, async ({ db, body, user }) => {
  const first = { ...emptyField("short_text"), label: "What do you need?", required: true };
  const form = must(
    await db
      .from("forms")
      .insert({ title: body.title || "Untitled form", fields: [first], created_by: user.id, ticket_map: { title_field: first.id, include_all: true } })
      .select(FORM_COLS)
      .single(),
  );
  return Response.json({ form }, { status: 201 });
});
