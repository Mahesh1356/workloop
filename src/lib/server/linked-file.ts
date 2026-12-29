import "server-only";
import { lookup } from "node:dns/promises";
import { get } from "node:https";
import { isIP } from "node:net";
import { ApiError, badRequest } from "@/lib/api/errors";
import { MAX_PREVIEW_BYTES } from "@/lib/shared/file-preview";
import { isPrivateAddress } from "@/lib/server/notify/send";

/** Only request public HTTPS files, pinning the connection to the checked DNS result. */
export async function fetchLinkedFile(url: URL, signal: AbortSignal, redirects = 2): Promise<{ bytes: Uint8Array; mime: string; name: string }> {
  if (url.protocol !== "https:" || url.username || url.password || url.port || isIP(url.hostname.replace(/^\[|\]$/g, ""))) {
    throw badRequest("Only public HTTPS file links can be previewed.");
  }
  const addresses = await lookup(url.hostname, { all: true, family: 4 }).catch(() => []);
  if (!addresses.length || addresses.some((entry) => isPrivateAddress(entry.address))) {
    throw badRequest("The file host is unavailable for preview.");
  }
  const address = addresses[0]!.address;
  return new Promise((resolve, reject) => {
    const request = get(url, {
      signal, family: 4, agent: false, lookup: (_hostname, _options, callback) => callback(null, address, 4),
      headers: { accept: "application/pdf,image/*,text/plain,text/markdown,text/csv,application/octet-stream", "accept-encoding": "identity" },
    }, async (response) => {
      try {
        const status = response.statusCode ?? 0;
        if ([301, 302, 303, 307, 308].includes(status) && response.headers.location && redirects > 0) {
          response.destroy();
          resolve(await fetchLinkedFile(new URL(response.headers.location, url), signal, redirects - 1));
          return;
        }
        if (status !== 200) throw badRequest(status === 401 || status === 403 ? "This file requires access from its provider." : "The provider couldn’t return this file for preview.");
        if (Number(response.headers["content-length"]) > MAX_PREVIEW_BYTES) throw new ApiError("payload_too_large", "This file is too large to preview.");
        const encoding = response.headers["content-encoding"];
        if (encoding && encoding !== "identity") throw badRequest("This provider returned a compressed response that can’t be previewed.");
        let size = 0;
        const chunks: Buffer[] = [];
        for await (const chunk of response) {
          const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          size += bytes.length;
          if (size > MAX_PREVIEW_BYTES) throw new ApiError("payload_too_large", "This file is too large to preview.");
          chunks.push(bytes);
        }
        resolve({
          bytes: Buffer.concat(chunks, size),
          mime: response.headers["content-type"] ?? "",
          name: decodeURIComponent(url.pathname.split("/").at(-1) ?? ""),
        });
      } catch (error) {
        response.destroy();
        reject(error instanceof ApiError ? error : badRequest("Couldn’t read the linked file."));
      }
    });
    request.on("error", () => reject(badRequest("Couldn’t reach the linked file.")));
  });
}
