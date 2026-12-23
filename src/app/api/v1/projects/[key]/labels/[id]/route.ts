import { updateDelete, labelSpec } from "../../../_lib/config";

/** Change one of the project's labels (PATCH, send version) or remove it (DELETE). */
export const { PATCH, DELETE } = updateDelete(labelSpec);
