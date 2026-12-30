import { z } from "zod";
import { NextResponse } from "next/server";
import { route, must } from "@/lib/api/route";
import { spaceFields } from "./_lib/spaces";

/** Docs spaces I can see, with my role. ?view=overview adds counts, archived and (for admins) trashed spaces. */
export const GET = route({ query: z.object({ view: z.enum(["overview"]).optional() }) }, async ({ db, query }) => {
  if (query.view === "overview") {
    const spaces = must(await db.rpc("spaces_overview"));
    return { spaces };
  }
  const spaces = must(await db.rpc("my_spaces"));
  return { spaces };
});

const createBody = z.object({
  name: spaceFields.name,
  description: spaceFields.description.optional(),
  icon: spaceFields.icon.optional(),
  visibility: spaceFields.visibility.default("workspace"),
});

/** Create a space (workspace members). The creator becomes its admin. */
export const POST = route({ usage: "doc_space_created", auth: "member", body: createBody }, async ({ db, body }) => {
  const space = must(await db.rpc("create_space", { p: body }).single());
  return NextResponse.json({ space }, { status: 201 });
});
