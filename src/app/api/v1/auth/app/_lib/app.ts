import "server-only";
import { z } from "zod";

/** What the app says about the phone it runs on (shown in Profile › Signed-in phones). */
export const deviceSchema = z.object({
  name: z.string().trim().min(1, "Give the phone a name").max(80),
  platform: z.enum(["ios", "android", "other"]),
  appVersion: z.string().trim().regex(/^\d+\.\d+\.\d+([-+][0-9A-Za-z.-]+)?$/, "Use a version like 1.2.3").max(32).optional(),
});
