import { z } from "zod";
import { route } from "@/lib/api/route";
import { usableInvite } from "../_lib";

const query = z.object({ token: z.string().min(20).max(200) });

/** Public: what an invite link is for (workspace name, role, email if set). Nothing else. */
export const GET = route({ auth: "public", query, limit: "invite" }, async ({ query, service }) => {
  const svc = service();
  const invite = await usableInvite(svc, query.token);
  const { data: ws } = await svc.from("workspace_settings").select("name").eq("id", 1).maybeSingle();
  return { workspace: ws?.name ?? "Workloop", role: invite.role, email: invite.email };
});
