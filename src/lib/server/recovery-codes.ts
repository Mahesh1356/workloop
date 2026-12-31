import "server-only";
import { createHmac, hkdfSync, randomInt } from "node:crypto";
import { env } from "@/lib/server/env";

/**
 * Recovery codes (WL-74): 10 one-time codes a person saves to get back in after
 * forgetting their password, with no email and no admin needed.
 *
 * A code is 10 characters shown as "XXXXX-XXXXX", from an alphabet without
 * look-alikes (no 0/O, 1/I/L, U). Only an HMAC of the normalised code is stored,
 * keyed from WORKLOOP_SECRET, so a database copy alone can't be used.
 * Changing WORKLOOP_SECRET makes existing codes stop working.
 */
export const RECOVERY_CODE_COUNT = 10;
const ALPHABET = "ABCDEFGHJKMNPQRSTVWXYZ23456789";
const LENGTH = 10;

function key(): Buffer {
  const secret = env.workloopSecret;
  if (!secret) throw new Error("WORKLOOP_SECRET is not set");
  return Buffer.from(hkdfSync("sha256", secret, "workloop", "workloop:recovery-codes:v1", 32));
}

/** Upper-case, without spaces or dashes; null when it can't be a code. */
export function normaliseRecoveryCode(input: string): string | null {
  const c = input.toUpperCase().replace(/[\s-]/g, "");
  if (c.length !== LENGTH) return null;
  for (const ch of c) if (!ALPHABET.includes(ch)) return null;
  return c;
}

export function hashRecoveryCode(code: string): string {
  const c = normaliseRecoveryCode(code);
  if (!c) throw new Error("Not a recovery code");
  return createHmac("sha256", key()).update(c).digest("base64url");
}

/** A new set of codes, formatted for people ("XXXXX-XXXXX"), all different. */
export function makeRecoveryCodes(count = RECOVERY_CODE_COUNT): string[] {
  const out = new Set<string>();
  while (out.size < count) {
    let c = "";
    for (let i = 0; i < LENGTH; i++) c += ALPHABET[randomInt(ALPHABET.length)];
    out.add(`${c.slice(0, 5)}-${c.slice(5)}`);
  }
  return [...out];
}
