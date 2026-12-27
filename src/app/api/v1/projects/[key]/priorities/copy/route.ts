import { copyConfigRoute } from "../../../_lib/copy";

/** Copy another project's priorities into this one (names this project already has are skipped). */
export const POST = copyConfigRoute("priorities");
