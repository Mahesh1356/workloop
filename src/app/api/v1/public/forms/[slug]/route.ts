import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/api/route";
import { FORM_COLS, canManage, contentOf, slugParams, type FormRow } from "@/app/api/v1/forms/_lib/forms";
import { publicHeaders } from "@/app/api/v1/public/docs/_lib/public";
import { findFillableForm } from "../_lib/fill";

const query = z.object({ preview: z.enum(["1"]).optional() });

/**
 * The questions of a form, for its fill page. Public forms need no sign-in;
 * others answer 401 with { sign_in: true } so the page can ask to sign in.
 * People who manage the form get its unpublished version instead (with
 * `preview: true`, and sending turned off) when they ask for ?preview=1, or
 * while the form has never been published.
 */
export const GET = route({ auth: "optional", params: slugParams, query, limit: "public_doc" }, async ({ db, service, params, query, user }) => {
  if (user) {
    const m = await db.from("forms").select(FORM_COLS).eq("slug", params.slug).is("deleted_at", null).maybeSingle();
    const mine = m.data as unknown as FormRow | null;
    if (mine && canManage(mine, user) && (query.preview || !mine.published_at)) {
      const c = contentOf(mine);
      return publicHeaders(
        NextResponse.json({
          form: { title: c.title, description: c.description, fields: c.fields, access: mine.access, accepting: false },
          preview: true,
          published: !!mine.published_at,
          signed_in: true,
        }),
      );
    }
  }
  const f = await findFillableForm(db, service(), params.slug, user);
  return publicHeaders(
    NextResponse.json({
      form: { title: f.title, description: f.description, fields: f.fields, access: f.access, accepting: f.accepting },
      signed_in: !!user,
    }),
  );
});
