import { z } from "zod";
import type { Db } from "@/lib/server/supabase";
import { route, must } from "@/lib/api/route";
import { ApiError, fromDbError, notFound } from "@/lib/api/errors";
import { updateVersioned } from "@/lib/api/versioned";
import { version } from "@/lib/shared/schemas";
import { MEMBER_SELECT, requireSpaceRole, spaceRole } from "../../../_lib/spaces";

const params = z.object({ id: z.uuid(), memberId: z.uuid() });

async function load(db: Db, spaceId: string, memberId: string) {
  const { data, error } = await db.from("space_members").select("id,role,user_id").eq("id", memberId).eq("space_id", spaceId).maybeSingle();
  if (error) throw fromDbError(error);
  if (!data) throw notFound("Member not found");
  return data;
}

/** A space must keep at least one admin among its people. */
async function guardLastAdmin(db: Db, spaceId: string, memberId: string) {
  const admins = must(await db.from("space_members").select("id").eq("space_id", spaceId).eq("role", "admin").not("user_id", "is", null));
  if (admins.length <= 1 && admins.some((a) => a.id === memberId)) {
    throw new ApiError("conflict", "A space needs at least one admin. Make someone else an admin first.");
  }
}

/** Change a member's role (space admins). */
export const PATCH = route({ params, body: z.object({ role: spaceRole, version }) }, async ({ db, params, body }) => {
  await requireSpaceRole(db, params.id, "admin");
  const m = await load(db, params.id, params.memberId);
  if (m.role === "admin" && body.role !== "admin" && m.user_id) await guardLastAdmin(db, params.id, m.id);
  const member = await updateVersioned(db, "space_members", m.id, body.version, { role: body.role }, MEMBER_SELECT);
  return { member };
});

/** Remove a person or team (space admins). */
export const DELETE = route({ params }, async ({ db, params }) => {
  await requireSpaceRole(db, params.id, "admin");
  const m = await load(db, params.id, params.memberId);
  if (m.role === "admin" && m.user_id) await guardLastAdmin(db, params.id, m.id);
  must(await db.from("space_members").delete().eq("id", m.id).select("id"));
  return { ok: true };
});
