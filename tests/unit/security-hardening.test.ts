import { afterEach, describe, expect, it } from "vitest";
import { readJsonBody } from "@/lib/api/body";
import { clientIp } from "@/lib/api/rate-limit";

function req(headers: Record<string, string>) {
  return { headers: new Headers(headers) } as Parameters<typeof clientIp>[0];
}

describe("readJsonBody (WL-65)", () => {
  it("parses a normal JSON body", async () => {
    const r = new Request("http://x/", { method: "POST", body: JSON.stringify({ a: 1 }) });
    await expect(readJsonBody(r, 1000)).resolves.toEqual({ a: 1 });
  });
  it("rejects a chunked oversized body without Content-Length", async () => {
    const stream = new ReadableStream({
      start(c) { c.enqueue(new TextEncoder().encode('{"a":"' + "x".repeat(5000) + '"}')); c.close(); },
    });
    const r = new Request("http://x/", { method: "POST", body: stream, duplex: "half" } as RequestInit & { duplex: "half" });
    await expect(readJsonBody(r, 1000)).rejects.toMatchObject({ code: "payload_too_large" });
  });
});

describe("clientIp (WL-63)", () => {
  afterEach(() => { delete process.env.VERCEL; delete process.env.WORKLOOP_TRUST_PROXY; });
  it("ignores spoofed X-Forwarded-For in direct deployments", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.2.3.4" }))).toBe("direct");
  });
  it("trusts forwarded headers on Vercel", () => {
    process.env.VERCEL = "1";
    expect(clientIp(req({ "x-forwarded-for": "1.2.3.4, 5.6.7.8" }))).toBe("1.2.3.4");
  });
});
