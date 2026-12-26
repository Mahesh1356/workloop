import { copyConfigRoute } from "../../../_lib/copy";

/** Copy another project's custom fields into this one (names this project already has are skipped). */
export const POST = copyConfigRoute("fields");
