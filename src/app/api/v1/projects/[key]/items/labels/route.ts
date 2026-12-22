import { z } from "zod";
import { route, must } from "@/lib/api/route";
import { keyParam, resolveProject } from "../../../../items/_lib/items";

const body = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});

const PALETTE = ["#ef4444", "#f97316", "#eab308", "#22c55e", "#14b8a6", "#3b82f6", "#6366f1", "#a855f7", "#ec4899", "#64748b"];

/** Quick label creation from the ticket label picker (project editors; RLS checks). */
export const POST = route({ params: keyParam, body }, async ({ db, params, body }) => {
  const project = await resolveProject(db, params.key);
  const color = body.color ?? PALETTE[Math.abs([...body.name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) % PALETTE.length]!;
  const label = must(await db.from("labels").insert({ project_id: project.id, name: body.name, color }).select("id,name,color").single());
  return Response.json({ label }, { status: 201 });
});
