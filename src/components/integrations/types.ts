export type Delivery = {
  id: string;
  delivery_id: string | null;
  event: string;
  action: string | null;
  status: "ok" | "ignored" | "error";
  message: string | null;
  linked: number;
  moved: number;
  created_at: string;
};

export type Provider = "github" | "bitbucket";
export const PROVIDER_NAME: Record<Provider, string> = { github: "GitHub", bitbucket: "Bitbucket" };

export type Connection = {
  id: string;
  provider?: Provider;
  name: string | null;
  repo_full_name: string | null;
  move_to_done_on_merge: boolean;
  done_on_fixes_commit: boolean;
  last_delivery_at: string | null;
  created_at: string;
  version: number;
  refs_count: number;
  deliveries: Delivery[];
  payload_url: string;
};

export type ConnectionsResponse = { project: { id: string; key: string }; webhook_base: string; connections: Connection[] };
export type CreatedConnection = { connection: Pick<Connection, "id" | "name" | "version">; secret: string; payload_url: string };

export type GitRef = {
  id: string;
  kind: "commit" | "pr" | "branch";
  number: number | null;
  sha: string | null;
  title: string | null;
  url: string | null;
  state: "open" | "closed" | "merged" | null;
  author: string | null;
  branch: string | null;
  repo: string | null;
  provider?: Provider;
  created_at: string;
  updated_at: string;
};
