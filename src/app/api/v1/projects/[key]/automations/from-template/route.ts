import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { useTemplate } from "@/lib/server/automations/store";
import { keyParams, resolveProject } from "../../../_lib/project";

/** Copy a template (built-in key or a saved template's id) into the project as a new, switched-off flow. */
export const POST = route(
  { params: keyParams, body: z.object({ template: z.string().min(1).max(80), name: z.string().trim().min(1).max(120).optional() }) },
  async ({ db, params, body, user, source }) => {
    const p = await resolveProject(db, params.key);
    const out = await useTemplate(db, p.id, user.id, body.template, source === "ai", body.name);
    return NextResponse.json({ flow: out.flow, webhook_token: out.webhookToken }, { status: 201 });
  },
);
