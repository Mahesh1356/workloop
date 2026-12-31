import { route, must } from "@/lib/api/route";
import { badRequest } from "@/lib/api/errors";
import { boardProjectKeys } from "@/lib/shared/combined-board";
import { BOARD_COLS, MAX_BOARDS, checkBoardWql, checkProject, createBody, sharesOf } from "./_lib";

/**
 * WL-26: my combined boards and those shared with me, with their home project, for the left
 * menu and the boards list.
 */
export const GET = route({ auth: "member" }, async ({ db, user }) => {
  const all = must(await db.from("boards").select(BOARD_COLS).order("name"));
  const mine = all.filter((b) => b.owner_id === user.id);
  const shared = all.filter((b) => b.owner_id !== user.id);
  const shares = await sharesOf(
    db,
    mine.map((b) => b.id),
  );
  const ownerIds = [...new Set(shared.map((b) => b.owner_id))];
  const { data: owners, error } = ownerIds.length
    ? await db.from("profiles").select("user_id,display_name,avatar_path").in("user_id", ownerIds)
    : { data: [], error: null };
  if (error) throw error;
  return {
    boards: [
      ...mine.map((b) => ({ ...b, project_keys: boardProjectKeys(b.wql), mine: true, shares: shares.get(b.id)!, owner: null })),
      ...shared.map((b) => ({
        ...b,
        project_keys: boardProjectKeys(b.wql),
        mine: false,
        shares: null,
        owner: (owners ?? []).find((o) => o.user_id === b.owner_id) ?? null,
      })),
    ],
  };
});

/** A new combined board. Its query must be a valid ticket query. */
export const POST = route({ auth: "member", body: createBody }, async ({ db, user, body }) => {
  const { count, error } = await db.from("boards").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
  if (error) throw error;
  if ((count ?? 0) >= MAX_BOARDS) throw badRequest(`You can have up to ${MAX_BOARDS} boards`);
  await checkBoardWql(db, user.id, body.wql);
  await checkProject(db, body.project_id);
  const { data: board, error: insertError } = await db
    .from("boards")
    .insert({ owner_id: user.id, name: body.name, wql: body.wql, project_id: body.project_id, columns: body.columns, swimlane: body.swimlane })
    .select(BOARD_COLS)
    .single();
  if (insertError) throw insertError;
  return Response.json(
    { board: { ...board, project_keys: boardProjectKeys(board.wql), mine: true, shares: { everyone: false, teams: [], people: [] }, owner: null } },
    { status: 201 },
  );
});
