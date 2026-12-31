import { createHmac } from "node:crypto";

/**
 * Signing for usage reports (WL-55). The collector gives each install a key once
 * (`telemetry.seozial.com/workloop/v1/register`), and every report then carries the time and an HMAC of
 * time + body, so nobody can send or change reports in this install's name. The fixed
 * examples in tests/unit/usage-signing.test.ts are what the collector checks against.
 */
export const TIME_HEADER = "x-workloop-time";
export const SIGNATURE_HEADER = "x-workloop-signature";

export function signReport(key: string, time: string, body: string): string {
  return createHmac("sha256", key).update(`${time}.${body}`).digest("hex");
}

/** Headers for one signed report. */
export function signedHeaders(key: string, body: string, now: Date = new Date()): Record<string, string> {
  const time = now.toISOString();
  return { "content-type": "application/json", [TIME_HEADER]: time, [SIGNATURE_HEADER]: signReport(key, time, body) };
}
