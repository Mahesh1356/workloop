import { z } from "zod";
import { MAX_LOG_MINUTES } from "@/lib/shared/duration";

/** WL-24: what a time log returns, with who logged it. */
export const WORKLOG_COLS = "id,work_item_id,user_id,minutes,spent_on,note,version,created_at,updated_at,user:profiles!work_logs_user_id_fkey(user_id,display_name,avatar_path)";

export const worklogFields = {
  minutes: z.number().int().min(1).max(MAX_LOG_MINUTES),
  spent_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
  note: z.string().trim().max(2000).nullable(),
};
