import { z } from "zod";

/** Schemas shared by API routes and UI forms, so the same rules run in both places. */
export const uuid = z.uuid();
export const email = z.email().max(254).transform((s) => s.trim().toLowerCase());
export const password = z.string().min(10, "Use at least 10 characters").max(128);
export const displayName = z.string().trim().min(1, "Enter a name").max(80);
export const projectKey = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]{1,5}$/, "2 to 6 capital letters or digits, starting with a letter");
export const plainDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export const version = z.number().int().min(1);
export const tiptapDoc = z
  .object({ type: z.literal("doc"), content: z.array(z.any()).optional() })
  .passthrough();

export const signInSchema = z.object({ email, password: z.string().min(1).max(128) });
export const setupOwnerSchema = z.object({
  email,
  password,
  displayName,
  secret: z.string().min(1, "Paste the WORKLOOP_SECRET you saved during deploy"),
});
export const mfaVerifySchema = z.object({ factorId: z.string().min(1), code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code") });

export const priorities = ["none", "low", "medium", "high", "urgent"] as const;
export const priority = z.enum(priorities);

export function suggestKey(name: string): string {
  const words = name.toUpperCase().replace(/[^A-Z0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  let k = words.length > 1 ? words.map((w) => w[0]).join("") : (words[0] ?? "WL").slice(0, 3);
  k = k.replace(/^[0-9]+/, "");
  if (k.length < 2) k = "WL";
  return k.slice(0, 6);
}
