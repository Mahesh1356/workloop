import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { keyParams, resolveProject } from "@/app/api/v1/projects/_lib/project";
import { payloadUrl, publicOrigin } from "../../../../_lib/github";

/** A project's code connections (GitHub and Bitbucket Cloud) with recent deliveries (project admins only). Secrets are never returned here. */
export const GET = route({ params: keyParams }, async ({ req, db, params }) => {
  const project = await resolveProject(db, params.key, "admin");
  const connections = must(await db.rpc("github_connections_list", { p_project: project.id })) as { id: string; provider?: string }[];
  const origin = await publicOrigin(req);
  return {
    project: { id: project.id, key: project.key },
    webhook_base: `${origin}/api/v1/integrations/github/webhook/`,
    connections: connections.map((c) => ({ ...c, payload_url: payloadUrl(origin, c.id, c.provider) })),
  };
});

const body = z.object({
  name: z.string().trim().max(120).nullable().optional(),
  move_to_done_on_merge: z.boolean().optional(),
  done_on_fixes_commit: z.boolean().optional(),
  provider: z.enum(["github", "bitbucket"]).default("github"),
});

/** Create a connection. The response carries the webhook secret: the only time it is ever shown. */
export const POST = route({ params: keyParams, body }, async ({ req, db, params, body: b }) => {
  const project = await resolveProject(db, params.key, "admin");
  const res = must(
    await db.rpc("github_create_connection", {
      p_project: project.id,
      p_name: b.name ?? undefined,
      p_move_to_done: b.move_to_done_on_merge ?? true,
      p_done_on_fixes: b.done_on_fixes_commit ?? false,
      p_provider: b.provider,
    }),
  ) as { connection: { id: string }; secret: string };
  return Response.json(
    { connection: res.connection, secret: res.secret, payload_url: payloadUrl(await publicOrigin(req), res.connection.id, b.provider) },
    { status: 201 },
  );
});
