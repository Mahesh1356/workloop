import "server-only";
import { ApiError, notFound } from "@/lib/api/errors";
import type { SessionUser } from "@/lib/api/route";
import type { Db } from "@/lib/server/supabase";
import type { FormField } from "@/lib/shared/forms";
import { FILL_COLS } from "@/app/api/v1/forms/_lib/forms";

export type FillForm = {
  id: string;
  title: string;
  description: string;
  fields: FormField[];
  access: "workspace" | "project" | "public";
  access_project_id: string | null;
  access_project_ids: string[];
  accepting: boolean;
  thank_you: string;
  deleted_at: string | null;
  published_at: string | null;
  ticket_enabled?: boolean;
  ticket_project_id?: string | null;
  ticket_status_id?: string | null;
  ticket_type_id?: string | null;
  ticket_map?: Record<string, unknown>;
};

const MISSING = "This form doesn't exist or was turned off.";

/**
 * Find a form by its link and check that the caller may fill it. Public forms are
 * read with the service client (no sign-in); every other form is read again as the
 * signed-in person, so row level security decides (workspace members, or the
 * members of one project).
 */
export async function findFillableForm(db: Db, service: Db, slug: string, user: SessionUser | null, extra = ""): Promise<FillForm> {
  const cols = FILL_COLS + extra;
  const pub = await service.from("forms").select(cols).eq("slug", slug).is("deleted_at", null).maybeSingle();
  const row = pub.data as unknown as FillForm | null;
  if (pub.error || !row) throw notFound(MISSING);
  if (!row.published_at) throw notFound("This form isn't published yet.");
  if (row.access === "public") return row;
  if (!user) throw new ApiError("unauthorized", "Sign in to fill this form", { sign_in: true });
  const mine = await db.from("forms").select(cols).eq("id", row.id).is("deleted_at", null).maybeSingle();
  if (mine.error || !mine.data) throw notFound("You don't have access to this form. Ask the person who shared it.");
  return mine.data as unknown as FillForm;
}
