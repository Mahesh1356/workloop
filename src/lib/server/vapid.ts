import "server-only";
import { createECDH, hkdfSync } from "node:crypto";
import { env } from "@/lib/server/env";

/**
 * Keys for browser push (VAPID), made from WORKLOOP_SECRET so no setup is needed:
 * the same secret always gives the same key pair, and nothing is stored.
 * Changing WORKLOOP_SECRET changes the keys, so everyone has to turn browser
 * notifications on again (old subscriptions are refused and cleaned up).
 *
 * NEXT_PUBLIC_VAPID_PUBLIC_KEY + VAPID_PRIVATE_KEY still win when both are set,
 * so deployments that already have their own pair keep it.
 */
export type VapidConfig = { publicKey: string; privateKey: string; subject: string };

const DEFAULT_SUBJECT = "mailto:mahesh@seozial.com";

/** The P-256 key pair for a secret, as base64url (public: 65-byte uncompressed point, private: 32 bytes). */
export function vapidKeysFromSecret(secret: string): { publicKey: string; privateKey: string } {
  // A random 32-byte value is a valid P-256 private key except in about 1 in 2^32 cases;
  // try the next derivation if it isn't.
  for (let i = 0; i < 16; i++) {
    const priv = Buffer.from(hkdfSync("sha256", secret, "workloop", `workloop:vapid:v1:${i}`, 32));
    try {
      const ecdh = createECDH("prime256v1");
      ecdh.setPrivateKey(priv);
      return { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: priv.toString("base64url") };
    } catch {
      /* out of range: next */
    }
  }
  throw new Error("Couldn't make push keys from WORKLOOP_SECRET");
}

let cached: { secret: string; keys: { publicKey: string; privateKey: string } } | null = null;

export function vapidConfig(): VapidConfig | null {
  const subject = process.env.VAPID_SUBJECT?.trim() || DEFAULT_SUBJECT;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (publicKey && privateKey) return { publicKey, privateKey, subject };
  const secret = env.workloopSecret;
  if (!secret) return null;
  if (cached?.secret !== secret) cached = { secret, keys: vapidKeysFromSecret(secret) };
  return { ...cached.keys, subject };
}
