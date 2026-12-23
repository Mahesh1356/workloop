import { listCreate, statusSpec } from "../../_lib/config";

/** List the project's statuses (board columns) (GET), or add one (POST, project admins; labels: members). */
export const { GET, POST } = listCreate(statusSpec);
