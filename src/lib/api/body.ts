import "server-only";
import { ApiError } from "./errors";

/**
 * Read a JSON body with a hard byte cap enforced while streaming, so a
 * chunked body without Content-Length cannot bypass the limit (WL-65).
 */
export async function readJsonBody(req: Request, maxBytes: number): Promise<unknown> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new ApiError("payload_too_large", "Request is too large");
  if (!req.body) throw new ApiError("bad_request", "Body must be JSON");
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new ApiError("payload_too_large", "Request is too large");
    }
    chunks.push(value);
  }
  const buf = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.byteLength; }
  try {
    return JSON.parse(new TextDecoder().decode(buf));
  } catch {
    throw new ApiError("bad_request", "Body must be JSON");
  }
}
