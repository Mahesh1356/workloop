import "server-only";
import { z } from "zod";
import type { NextRequest } from "next/server";
import { ApiError } from "@/lib/api/errors";
import { publicOrigin } from "@/app/api/v1/integrations/_lib/github";
import { MeetingError } from "@/lib/server/calendar/providers";
import { markExpired } from "@/lib/server/calendar/store";
import { MEETING_PROVIDERS, type MeetingProvider } from "@/lib/shared/meetings";

export const providerParams = z.object({ provider: z.enum(MEETING_PROVIDERS) });
export const CONNECT_COOKIE = "wl_calendar_connect";
export const COOKIE_PATH = "/api/v1/calendar";
/** What the connect cookie holds, encrypted, while someone is at Google or Microsoft. */
export type ConnectState = {
  user: string;
  provider: MeetingProvider;
  state: string;
  verifier: string;
  exp: number;
  /** org: an admin approving company-wide access at Microsoft (same callback address). */
  kind?: "connect" | "org";
};

export const redirectUri = async (req: NextRequest, provider: MeetingProvider) => `${await publicOrigin(req)}${COOKIE_PATH}/callback/${provider}`;

/** Provider problems as a clear answer; `reconnect` tells the page to offer Connect again. */
export async function asApiError(e: unknown, userId: string, provider: MeetingProvider): Promise<unknown> {
  if (!(e instanceof MeetingError)) return e;
  if (e.reconnect) await markExpired(userId, provider);
  return new ApiError("conflict", e.message, { reconnect: e.reconnect });
}
