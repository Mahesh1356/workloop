import { updateDelete, typeSpec } from "../../../_lib/config";

/** Change one of the project's ticket types (PATCH, send version) or remove it (DELETE). */
export const { PATCH, DELETE } = updateDelete(typeSpec);
