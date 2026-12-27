import { updateDelete, prioritySpec } from "../../../_lib/config";

/** Rename, recolour or change the icon of a priority (PATCH, send version), or remove it (DELETE ?move_to=). */
export const { PATCH, DELETE } = updateDelete(prioritySpec);
