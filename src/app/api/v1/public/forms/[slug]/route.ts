import { NextResponse } from "next/server";
import { route } from "@/lib/api/route";
import { slugParams } from "@/app/api/v1/forms/_lib/forms";
import { publicHeaders } from "@/app/api/v1/public/docs/_lib/public";
import { findFillableForm } from "../_lib/fill";

/**
 * The questions of a form, for its fill page. Public forms need no sign-in;
 * others answer 401 with { sign_in: true } so the page can ask to sign in.
 */
export const GET = route({ auth: "optional", params: slugParams, limit: "public_doc" }, async ({ db, service, params, user }) => {
  const f = await findFillableForm(db, service(), params.slug, user);
  return publicHeaders(
    NextResponse.json({
      form: { title: f.title, description: f.description, fields: f.fields, access: f.access, accepting: f.accepting },
      signed_in: !!user,
    }),
  );
});
