import "server-only";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "@/lib/server/env";

/**
 * Encrypts small secrets (webhook URLs, signing secrets) with AES-256-GCM.
 * The key is derived from WORKLOOP_SECRET with HKDF, so rotating WORKLOOP_SECRET
 * makes stored values unreadable: channels then need their URL pasted again.
 * Format: "v1.<iv>.<tag>.<ciphertext>", each part base64url.
 */
function key(): Buffer {
  const secret = env.workloopSecret;
  if (!secret) throw new Error("WORKLOOP_SECRET is not set");
  return Buffer.from(hkdfSync("sha256", secret, "workloop", "workloop:seal:v1", 32));
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64url"), c.getAuthTag().toString("base64url"), body.toString("base64url")].join(".");
}

export function unseal(sealed: string): string {
  const [v, iv, tag, body] = sealed.split(".");
  if (v !== "v1" || !iv || !tag || body === undefined) throw new Error("Unknown sealed format");
  const d = createDecipheriv("aes-256-gcm", key(), Buffer.from(iv, "base64url"));
  d.setAuthTag(Buffer.from(tag, "base64url"));
  return Buffer.concat([d.update(Buffer.from(body, "base64url")), d.final()]).toString("utf8");
}
