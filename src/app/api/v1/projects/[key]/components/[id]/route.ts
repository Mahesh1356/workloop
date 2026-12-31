import { updateDelete, componentSpec } from "../../../_lib/config";

/** Change a component (PATCH, send version) or delete it (DELETE, project admins). Tickets stay; ?move_to=<component id> gives them that one instead. */
export const { PATCH, DELETE } = updateDelete(componentSpec);
