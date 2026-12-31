import { z } from "zod";
import { track } from "@/lib/server/usage/track";
import { route, must } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { uuid } from "@/lib/shared/schemas";
import type { Answers } from "@/lib/shared/forms";
import { loadItemRow } from "@/app/api/v1/items/_lib/items";
import { createTicketForResponse, loadManagedForm, responseParams } from "../../../../_lib/forms";

const body = z.object({
  project_id: uuid.optional(),
  status_id: uuid.nullable().optional(),
  type_id: uuid.nullable().optional(),
});

/**
 * "Create ticket" on one response: a form manager turns it into a ticket by hand,
 * in the form's ticket project or another project they can create tickets in.
 */
export const POST = route({ usage: "form_response_to_ticket", params: responseParams, body }, async ({ db, params, body: b, user }) => {
  const form = await loadManagedForm(db, params.id, user);
  const response = must(
    await db.from("form_responses").select("id,number,answers,submitted_by").eq("id", params.rid).eq("form_id", params.id).maybeSingle(),
    "Response not found",
  ) as { id: string; number: number; answers: Answers; submitted_by: string | null };
  const project_id = b.project_id ?? form.ticket_project_id;
  if (!project_id) throw badRequest("Pick a project for the ticket");
  const same = project_id === form.ticket_project_id;
  const created = await createTicketForResponse(db, form, response, {
    project_id,
    status_id: b.status_id !== undefined ? b.status_id : same ? form.ticket_status_id : null,
    type_id: b.type_id !== undefined ? b.type_id : same ? form.ticket_type_id : null,
  });
  const item = await loadItemRow(db, created.id);
  track({ event: "ticket_created", source: "automation", detail: "form" });
  return Response.json({ item }, { status: 201 });
});
