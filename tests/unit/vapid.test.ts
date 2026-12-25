import { createECDH, createSign, createVerify, createPublicKey, createPrivateKey } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { vapidConfig, vapidKeysFromSecret } from "@/lib/server/vapid";

const SECRET_A = "a".repeat(44);
const SECRET_B = "b".repeat(44);

function jwk(publicKey: string, privateKey?: string) {
  const pub = Buffer.from(publicKey, "base64url");
  return {
    kty: "EC",
    crv: "P-256",
    x: pub.subarray(1, 33).toString("base64url"),
    y: pub.subarray(33, 65).toString("base64url"),
    ...(privateKey ? { d: privateKey } : {}),
  };
}

describe("browser push keys from WORKLOOP_SECRET", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("gives the same valid P-256 pair for the same secret", () => {
    const one = vapidKeysFromSecret(SECRET_A);
    expect(vapidKeysFromSecret(SECRET_A)).toEqual(one);
    // Sizes web-push expects: 65-byte uncompressed public point, 32-byte private key.
    expect(Buffer.from(one.publicKey, "base64url")).toHaveLength(65);
    expect(Buffer.from(one.privateKey, "base64url")).toHaveLength(32);
    // The public key really belongs to the private key.
    const ecdh = createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(one.privateKey, "base64url"));
    expect(ecdh.getPublicKey().toString("base64url")).toBe(one.publicKey);
    // And it signs like a VAPID key would.
    const signer = createSign("SHA256");
    signer.update("hello");
    const sig = signer.sign(createPrivateKey({ key: jwk(one.publicKey, one.privateKey), format: "jwk" }));
    const verifier = createVerify("SHA256");
    verifier.update("hello");
    expect(verifier.verify(createPublicKey({ key: jwk(one.publicKey), format: "jwk" }), sig)).toBe(true);
  });

  it("gives a different pair for a different secret", () => {
    expect(vapidKeysFromSecret(SECRET_B).publicKey).not.toBe(vapidKeysFromSecret(SECRET_A).publicKey);
  });

  it("uses WORKLOOP_SECRET when no keys are set", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    vi.stubEnv("WORKLOOP_SECRET", SECRET_A);
    expect(vapidConfig()?.publicKey).toBe(vapidKeysFromSecret(SECRET_A).publicKey);
  });

  it("keeps a deployment's own keys when both are set", () => {
    vi.stubEnv("WORKLOOP_SECRET", SECRET_A);
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "own-public");
    vi.stubEnv("VAPID_PRIVATE_KEY", "own-private");
    expect(vapidConfig()).toMatchObject({ publicKey: "own-public", privateKey: "own-private" });
  });

  it("is off without a secret or keys", () => {
    vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "");
    vi.stubEnv("VAPID_PRIVATE_KEY", "");
    vi.stubEnv("WORKLOOP_SECRET", "");
    expect(vapidConfig()).toBeNull();
  });
});
