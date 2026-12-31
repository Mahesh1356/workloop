import { z } from "zod";
import { route } from "@/lib/api/route";
import { conflict } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { ticketMap } from "@/lib/shared/forms";
import { FORM_COLS, fitTicketMap, formParams, loadManagedForm } from "../../_lib/forms";

/**
 * Publish a form: the first time, its link starts working; after that, its saved
 * changes (title, description, questions) go live. Ticket fields mapped to a
 * question that was removed, or that can't fill that field any more, are unmapped.
 */
export const POST = route({ usage: "form_published", params: formParams, body: z.object({ version }).strict() }, async ({ db, params, body, user }) => {
  const cur = await loadManagedForm(db, params.id, user);
  if (cur.published_at && !cur.draft) throw conflict("There are no changes to publish");
  const live = cur.draft ?? { title: cur.title, description: cur.description, fields: cur.fields };
  const patch = {
    title: live.title,
    description: live.description,
    fields: live.fields,
    draft: null,
    ticket_map: fitTicketMap(live.fields, ticketMap.parse(cur.ticket_map ?? {})),
    published_at: cur.published_at ?? new Date().toISOString(),
  };
  const form = await updateVersioned(db, "forms", params.id, body.version, patch as never, FORM_COLS);
  return { form };
});
