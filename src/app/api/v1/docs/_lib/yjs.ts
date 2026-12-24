// Yjs helpers for doc saves and restores. Pure functions (unit tested).
import * as Y from "yjs";
import { getSchema } from "@tiptap/core";
import { Node as PMNode, type Schema } from "@tiptap/pm/model";
import { prosemirrorJSONToYDoc, updateYFragment, yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import { docSchemaExtensions, YDOC_FIELD } from "@/components/docs/doc-schema";

export const toB64 = (u: Uint8Array) => Buffer.from(u.buffer, u.byteOffset, u.byteLength).toString("base64");
export const fromB64 = (s: string) => new Uint8Array(Buffer.from(s, "base64"));

let schemaCache: Schema | null = null;
export function docSchema(): Schema {
  return (schemaCache ??= getSchema(docSchemaExtensions()));
}

/** Throws if the bytes are not a Yjs update. */
export function assertUpdate(u: Uint8Array) {
  Y.decodeUpdate(u); // throws on garbage
}

/** Merge a client update into the stored state (commutative, safe to retry). */
export function mergeState(stored: Uint8Array | null, update: Uint8Array): Uint8Array {
  if (!stored || stored.byteLength === 0) return Y.mergeUpdates([update]);
  return Y.mergeUpdates([stored, update]);
}

type DeleteRanges = Map<number, { clock: number; len: number }[]>;

function deleteRanges(update: Uint8Array): DeleteRanges {
  const { ds } = Y.decodeUpdate(update);
  const out: DeleteRanges = new Map();
  ds.clients.forEach((items, client) => {
    out.set(client, items.map((i) => ({ clock: i.clock, len: i.len })).sort((a, b) => a.clock - b.clock));
  });
  return out;
}

function covered(range: { clock: number; len: number }, ranges: { clock: number; len: number }[] | undefined): boolean {
  if (!ranges) return false;
  let at = range.clock;
  const end = range.clock + range.len;
  for (const r of ranges) {
    if (r.clock > at) break;
    if (r.clock + r.len > at) at = r.clock + r.len;
    if (at >= end) return true;
  }
  return at >= end;
}

/**
 * Does the stored state hold edits the client hasn't seen? If not, the
 * client's Tiptap JSON already matches the merged state and can be stored as
 * is (cheap). Compares state vectors (insertions) and delete sets (deletions).
 * `clientUpdate` must carry the client's full delete set, which
 * Y.encodeStateAsUpdate always includes.
 */
export function serverHasExtra(stored: Uint8Array | null, clientUpdate: Uint8Array, clientSV: Uint8Array): boolean {
  if (!stored || stored.byteLength === 0) return false;
  const serverSV = Y.decodeStateVector(Y.encodeStateVectorFromUpdate(stored));
  const cSV = Y.decodeStateVector(clientSV);
  for (const [client, clock] of serverSV) {
    if ((cSV.get(client) ?? 0) < clock) return true;
  }
  const serverDs = deleteRanges(stored);
  if (serverDs.size === 0) return false;
  const clientDs = deleteRanges(clientUpdate);
  for (const [client, ranges] of serverDs) {
    const theirs = clientDs.get(client);
    for (const r of ranges) if (!covered(r, theirs)) return true;
  }
  return false;
}

/** Tiptap JSON of a Yjs state (used when the server knows more than the client). */
export function contentFromState(state: Uint8Array): { type: string; content: unknown[] } {
  const ydoc = new Y.Doc({ gc: false });
  Y.applyUpdate(ydoc, state);
  const json = yXmlFragmentToProsemirrorJSON(ydoc.getXmlFragment(YDOC_FIELD)) as { type: string; content: unknown[] };
  ydoc.destroy();
  return { type: "doc", content: json.content ?? [] };
}

/** First Yjs state for a doc that only has Tiptap JSON (created once, then stored). */
export function stateFromContent(content: unknown): Uint8Array {
  const ydoc = prosemirrorJSONToYDoc(docSchema(), content, YDOC_FIELD);
  const out = Y.encodeStateAsUpdate(ydoc);
  ydoc.destroy();
  return out;
}

/**
 * Restore = a new Yjs edit that turns the current document into the old
 * content. Everyone's history stays, and live editors merge it like any edit.
 */
export function restoreState(stored: Uint8Array | null, content: unknown): { state: Uint8Array; update: Uint8Array } {
  const ydoc = new Y.Doc({ gc: false });
  if (stored && stored.byteLength) Y.applyUpdate(ydoc, stored);
  const before = Y.encodeStateVector(ydoc);
  const node = PMNode.fromJSON(docSchema(), content ?? { type: "doc", content: [] });
  updateYFragment(ydoc, ydoc.getXmlFragment(YDOC_FIELD), node, { mapping: new Map(), isOMark: new Map() });
  const state = Y.encodeStateAsUpdate(ydoc);
  const update = Y.encodeStateAsUpdate(ydoc, before);
  ydoc.destroy();
  return { state, update };
}

/**
 * A save from a client without Yjs (the phone app): a new Yjs edit that turns
 * the stored document into `content` (and sets the live title when given).
 * Like a restore, it is an ordinary edit that live editors merge.
 */
export function contentState(stored: Uint8Array | null, content: unknown, title?: string | null): { state: Uint8Array; update: Uint8Array } {
  const ydoc = new Y.Doc({ gc: false });
  if (stored && stored.byteLength) Y.applyUpdate(ydoc, stored);
  const before = Y.encodeStateVector(ydoc);
  const node = PMNode.fromJSON(docSchema(), content ?? { type: "doc", content: [] });
  ydoc.transact(() => {
    updateYFragment(ydoc, ydoc.getXmlFragment(YDOC_FIELD), node, { mapping: new Map(), isOMark: new Map() });
    if (typeof title === "string" && title.length) {
      const meta = ydoc.getMap<string>("meta");
      if (meta.get("title") !== title) meta.set("title", title);
    }
  });
  const state = Y.encodeStateAsUpdate(ydoc);
  const update = Y.encodeStateAsUpdate(ydoc, before);
  ydoc.destroy();
  return { state, update };
}
