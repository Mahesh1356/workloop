import "server-only";
import { Agent as HttpAgent, request as httpRequest } from "node:http";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import type { LookupFunction } from "node:net";

/**
 * Outbound request to a hostname whose addresses were already resolved and
 * validated by the caller (WL-64). The connection uses only those addresses:
 * DNS is never asked again, so a low-TTL domain cannot answer public for the
 * check and private for the connection (DNS rebinding / TOCTOU). TLS SNI and
 * certificate checks still use the hostname, and the Host header is the
 * hostname, exactly as with fetch.
 */
export function pinnedLookup(addresses: string[]): LookupFunction {
  return ((_hostname: string, options: { all?: boolean }, callback: (...args: unknown[]) => void) => {
    const list = addresses.map((address) => ({ address, family: isIP(address) }));
    if (options?.all) callback(null, list);
    else callback(null, list[0]!.address, list[0]!.family);
  }) as LookupFunction;
}

export type PinnedResponse = { status: number; text: string; truncated: boolean };

/** One request, no redirects followed, body read up to maxBytes. Throws on network error/timeout. */
export function pinnedRequest(
  url: URL,
  addresses: string[],
  opts: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs: number; maxBytes: number },
): Promise<PinnedResponse> {
  return new Promise((resolve, reject) => {
    const secure = url.protocol === "https:";
    // An explicit agent: Node's env-proxy support (NODE_USE_ENV_PROXY) would
    // otherwise route around the pinned lookup entirely.
    const agent = secure ? new HttpsAgent({ lookup: pinnedLookup(addresses) }) : new HttpAgent({ lookup: pinnedLookup(addresses) });
    const req = (secure ? httpsRequest : httpRequest)(
      url,
      { method: opts.method ?? "GET", headers: opts.body ? { "Content-Length": Buffer.byteLength(opts.body), ...opts.headers } : opts.headers, agent, timeout: opts.timeoutMs },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        res.on("data", (chunk: Buffer) => {
          if (size + chunk.length > opts.maxBytes) {
            truncated = true;
            chunks.push(chunk.subarray(0, Math.max(0, opts.maxBytes - size)));
            size = opts.maxBytes;
            res.destroy();
            resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8"), truncated });
            return;
          }
          size += chunk.length;
          chunks.push(chunk);
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8"), truncated }));
        res.on("error", reject);
      },
    );
    req.on("timeout", () => req.destroy(Object.assign(new Error("timeout"), { name: "TimeoutError" })));
    req.on("error", reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}
