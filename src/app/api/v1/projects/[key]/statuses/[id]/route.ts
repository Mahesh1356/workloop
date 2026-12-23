import { updateDelete, statusSpec } from "../../../_lib/config";

/** Change one of the project's statuses (board columns) (PATCH, send version) or remove it (DELETE). */
export const { PATCH, DELETE } = updateDelete(statusSpec);
