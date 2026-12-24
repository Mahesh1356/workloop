import "server-only";
import { env } from "@/lib/server/env";
import { toB64 } from "./yjs";

const CHUNK = 180_000; // same split as the browser transport (src/lib/client/live/supabase-transport.ts)

/**
 * Send a Yjs edit made on the server to everyone who has the page open, on the
 * page's live channel, as if a live editor had typed it. Best effort: an
 * editor that misses it still gets the change with its next save.
 */
export async function broadcastDocUpdate(docId: string, update: Uint8Array): Promise<boolean> {
  if (!env.supabaseUrl || !env.supabaseSecretKey || update.byteLength <= 2) return false;
  const u = toB64(update);
  const n = Math.ceil(u.length / CHUNK);
  const cid = `srv${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const payloads: Record<string, unknown>[] =
    n <= 1 ? [{ u }] : Array.from({ length: n }, (_v, i: number) => ({ cid, i, n, part: u.slice(i * CHUNK, (i + 1) * CHUNK), meta: {} }));
  try {
    const res = await fetch(`${env.supabaseUrl}/realtime/v1/api/broadcast`, {
      method: "POST",
      headers: { "content-type": "application/json", apikey: env.supabaseSecretKey, authorization: `Bearer ${env.supabaseSecretKey}` },
      body: JSON.stringify({ messages: payloads.map((payload) => ({ topic: `doc:${docId}`, event: "update", payload, private: true })) }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
