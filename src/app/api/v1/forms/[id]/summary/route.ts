import { route, must } from "@/lib/api/route";
import { formParams, loadManagedForm } from "../../_lib/forms";

/** Per question: how many answered, counts for choices and ratings, recent text answers. */
export const GET = route({ params: formParams }, async ({ db, params, user }) => {
  await loadManagedForm(db, params.id, user);
  return must(await db.rpc("form_summary", { p_form: params.id }));
});
