import { listCreate, prioritySpec } from "../../_lib/config";

/** List the project's priorities in order (GET), or add one (POST, project admins). */
export const { GET, POST } = listCreate(prioritySpec);
