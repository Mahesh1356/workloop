import "server-only";
import { z } from "zod";
import type { Db } from "@/lib/server/supabase";
import { notFound } from "@/lib/api/errors";
import { hashToken } from "@/lib/server/tokens";
import { LIMITS } from "@/lib/api/rate-limit";
import { MARKDOWN_FILE_NODE } from "@/lib/shared/markdown-file";

/** Tokens are 32 random bytes in base64url (43 characters). */
export const tokenParam = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{40,64}$/) });

export type PublicDoc = { id: string; title: string; icon: string | null; content: unknown; updated_at: string; public_expires_at: string | null };

/**
 * Find the doc for a public token. Uses the service client, but only after
 * hashing the token and only for an enabled, unexpired, non-trashed page in
 * a non-trashed space. Every miss is the same 404.
 */
export async function findPublicDoc(service: Db, token: string): Promise<PublicDoc> {
  const r = await service
    .from("docs")
    .select("id,title,icon,content,updated_at,public_expires_at,space:spaces!inner(deleted_at)")
    .eq("public_token_hash", hashToken(token))
    .not("public_enabled_at", "is", null)
    .is("deleted_at", null)
    .is("space.deleted_at", null)
    .maybeSingle();
  const d = r.data;
  if (r.error || !d) throw notFound("This link doesn't work. It may have been turned off or expired.");
  if (d.public_expires_at && new Date(d.public_expires_at).getTime() <= Date.now()) {
    throw notFound("This link doesn't work. It may have been turned off or expired.");
  }
  return { id: d.id, title: d.title, icon: d.icon, content: d.content, updated_at: d.updated_at, public_expires_at: d.public_expires_at };
}

export function publicHeaders(res: Response) {
  res.headers.set("X-Robots-Tag", "noindex, nofollow");
  res.headers.set("X-RateLimit-Limit", String(LIMITS.public_doc.limit));
  res.headers.set("RateLimit-Policy", `${LIMITS.public_doc.limit};w=${LIMITS.public_doc.window}`);
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

const FILE_SRC = /^\/api\/v1\/files\/([0-9a-f-]{36})(\?.*)?$/i;

type DocNode = { type?: string; attrs?: Record<string, unknown>; content?: unknown[] };

/** Markdown downloads are shared only when an inline viewer references the attachment. */
export function hasMarkdownAttachment(node: unknown, fileId: string): boolean {
  if (!node || typeof node !== "object") return false;
  const { type, attrs, content } = node as DocNode;
  return (type === MARKDOWN_FILE_NODE && attrs?.fileId === fileId)
    || (Array.isArray(content) && content.some((child) => hasMarkdownAttachment(child, fileId)));
}

/** Point stored attachment blocks at the token-checked public file route. */
export function rewritePublicAttachments(content: unknown, token: string): unknown {
  const walk = (n: unknown): unknown => {
    if (!n || typeof n !== "object") return n;
    const node = n as DocNode;
    let attrs = node.attrs;
    if (node.type === "image" && attrs) {
      const src = typeof attrs.src === "string" ? attrs.src : "";
      const id = (typeof attrs.fileId === "string" && attrs.fileId) || src.match(FILE_SRC)?.[1];
      if (id) attrs = { ...attrs, src: `/api/v1/public/docs/${token}/files/${id}` };
    }
    if (node.type === MARKDOWN_FILE_NODE) attrs = { ...attrs, publicToken: token };
    return { ...node, attrs, content: Array.isArray(node.content) ? node.content.map(walk) : node.content };
  };
  return walk(content);
}
