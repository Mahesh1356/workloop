import { listCreate, labelSpec } from "../../_lib/config";

/** List the project's labels (GET), or add one (POST, project admins; labels: members). */
export const { GET, POST } = listCreate(labelSpec);
