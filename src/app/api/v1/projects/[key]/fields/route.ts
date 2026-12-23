import { listCreate, fieldSpec } from "../../_lib/config";

/** List the project's custom fields (GET), or add one (POST, project admins; labels: members). */
export const { GET, POST } = listCreate(fieldSpec);
