import { route } from "@/lib/api/route";
import { calendarState } from "@/lib/server/calendar/store";

/** Which meeting providers this workspace has on, and which of them I connected. */
export const GET = route({ auth: "member" }, async ({ user }) => calendarState(user.id));
