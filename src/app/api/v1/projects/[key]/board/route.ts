import { z } from "zod";
import { route } from "@/lib/api/route";
import { keyParams, rpcData } from "../../../sprints/_lib/planning";

const list = <T extends z.ZodType<string>>(inner: T) =>
  z.preprocess(
    (v) => (typeof v === "string" && v ? v.slice(0, 4000).split(",").map((x) => x.trim()).filter(Boolean) : []),
    z.array(inner).max(100),
  );

const query = z.object({
  sprint: z.union([z.enum(["active", "all", "backlog"]), z.uuid()]).optional(),
  assignee: list(z.union([z.uuid(), z.literal("none")])),
  label: list(z.uuid()),
  component: list(z.uuid()),
  priority: list(z.enum(["none", "low", "medium", "high", "urgent"])),
  type: list(z.uuid()),
  q: z.string().trim().max(200).optional(),
  blocked: z.enum(["1", "0", "true", "false"]).optional(),
});

/**
 * Board data in one SQL call: project basics, ordered statuses (with WIP limits and counts),
 * lightweight cards, types, labels, people and the active sprint summary.
 */
export const GET = route({ params: keyParams, query }, async ({ db, params, query: q }) => {
  const filters = {
    assignees: q.assignee.filter((a: string) => a !== "none"),
    unassigned: q.assignee.includes("none"),
    labels: q.label,
    components: q.component,
    priorities: q.priority,
    types: q.type,
    q: q.q ?? "",
    blocked: q.blocked === "1" || q.blocked === "true",
  };
  return rpcData(
    await db.rpc("planning_board", { p_key: params.key, p_sprint: q.sprint ?? "active", p_filters: filters }),
    "Project not found",
  );
});
