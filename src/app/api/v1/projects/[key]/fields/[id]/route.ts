import { updateDelete, fieldSpec } from "../../../_lib/config";

/** Change one of the project's custom fields (PATCH, send version) or remove it (DELETE). */
export const { PATCH, DELETE } = updateDelete(fieldSpec);
