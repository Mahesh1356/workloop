import { listCreate, typeSpec } from "../../_lib/config";

/** List the project's ticket types (GET), or add one (POST, project admins; labels: members). */
export const { GET, POST } = listCreate(typeSpec);
