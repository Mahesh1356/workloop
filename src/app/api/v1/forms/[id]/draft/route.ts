import { z } from "zod";
import { route } from "@/lib/api/route";
import { conflict } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { FORM_COLS, formParams, loadManagedForm } from "../../_lib/forms";

/** Throw away the unpublished changes: the builder goes back to the published form. */
export const DELETE = route({ params: formParams, body: z.object({ version }).strict() }, async ({ db, params, body, user }) => {
  const cur = await loadManagedForm(db, params.id, user);
  if (!cur.draft) throw conflict("There are no unpublished changes");
  const form = await updateVersioned(db, "forms", params.id, body.version, { draft: null } as never, FORM_COLS);
  return { form };
});
