import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { fromDbError } from "@/lib/api/errors";
import { loadFlow, needManage } from "@/lib/server/automations/store";
import { idParam } from "../../_lib";

/** Save a flow as a template, so other projects can copy it. */
export const POST = route(
  { params: idParam, body: z.object({ name: z.string().trim().min(1).max(120).optional(), description: z.string().trim().max(2000).optional() }) },
  async ({ db, params, body, user }) => {
    const flow = await loadFlow(db, params.id);
    await needManage(db, flow.project_id);
    const r = await db
      .from("automation_templates")
      .insert({ name: body.name ?? flow.name, description: body.description ?? flow.description, graph: flow.graph, source_project_id: flow.project_id, created_by: user.id })
      .select("id,name,description,created_at")
      .single();
    if (r.error) throw fromDbError(r.error);
    return NextResponse.json({ template: r.data }, { status: 201 });
  },
);
