import { z } from "zod";
import { route } from "@/lib/api/route";
import { ApiError } from "@/lib/api/errors";
import { newToken } from "@/lib/server/tokens";
import { appUrl, requestOrigin } from "@/lib/server/app-url";
import { docState } from "../../../docs/_lib/docs";

/** The app's editor page for one doc: /app/docs/<id>/edit, with an optional theme. */
const NEXT_RE = /^\/app\/docs\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/edit(?:\?theme=(?:light|dark))?$/;
const body = z.object({ next: z.string().max(300).regex(NEXT_RE, "Use a path like /app/docs/<id>/edit?theme=dark") });

export const HANDOFF_TTL_SECONDS = 60;

/**
 * The phone app opens the web's Docs editor in a WebView. With its bearer
 * token, it asks here for a one-time link that signs the WebView in as the
 * same person and opens that one page of the editor. The link works once,
 * for 60 seconds. The WebView's session is tied to the phone: removing the
 * phone ends it too.
 */
export const POST = route({ body }, async ({ db, body, user, appSession, service, req }) => {
  if (!appSession) throw new ApiError("bad_request", "This is for the phone app, signed in with its token.");
  const docId = NEXT_RE.exec(body.next)![1]!;
  await docState(db, docId); // 404 when the page doesn't exist or this person can't see it
  const { token, hash } = newToken();
  const expires = new Date(Date.now() + HANDOFF_TTL_SECONDS * 1000);
  const ins = await service().from("app_handoff_codes").insert({
    code_hash: hash,
    app_session_id: appSession.id,
    user_id: user.id,
    doc_id: docId,
    next_path: body.next,
    aal: user.aal,
    expires_at: expires.toISOString(),
  });
  if (ins.error) throw new ApiError("internal", "Couldn't make the link");
  // The same address the app is talking to, so the WebView's cookies land where the app expects them.
  const base = requestOrigin(req) ?? (await appUrl()) ?? req.nextUrl.origin;
  return { url: `${base}/auth/app/handoff?code=${token}`, expiresAt: expires.toISOString() };
});
