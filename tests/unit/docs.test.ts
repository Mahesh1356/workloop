import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import { contentFromState, fromB64, mergeState, restoreState, serverHasExtra, stateFromContent, toB64 } from "@/app/api/v1/docs/_lib/yjs";
import { docToHtml } from "@/app/api/v1/docs/_lib/html";
import { cleanHtml } from "@/lib/server/sanitize";
import { YDOC_FIELD } from "@/components/docs/doc-schema";
import { buildTree, flattenTree, moveTarget } from "@/components/docs/tree-utils";

const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const doc = (...texts: string[]) => ({ type: "doc", content: texts.map(para) });

function textOf(state: Uint8Array) {
  const d = new Y.Doc();
  Y.applyUpdate(d, state);
  return JSON.stringify(d.getXmlFragment(YDOC_FIELD).toJSON());
}

describe("docs yjs helpers", () => {
  it("builds a state from Tiptap JSON and reads it back", () => {
    const s = stateFromContent(doc("Hello", "World"));
    const back = contentFromState(s);
    expect(back.type).toBe("doc");
    expect(JSON.stringify(back)).toContain("Hello");
    expect(JSON.stringify(back)).toContain("World");
  });

  it("merges two concurrent edits and keeps both", () => {
    const base = stateFromContent(doc("Base"));
    const a = new Y.Doc();
    const b = new Y.Doc();
    Y.applyUpdate(a, base);
    Y.applyUpdate(b, base);
    const pa = new Y.XmlElement("paragraph");
    pa.insert(0, [new Y.XmlText("From A")]);
    a.getXmlFragment(YDOC_FIELD).push([pa]);
    const pb = new Y.XmlElement("paragraph");
    pb.insert(0, [new Y.XmlText("From B")]);
    b.getXmlFragment(YDOC_FIELD).push([pb]);
    const merged = mergeState(mergeState(base, Y.encodeStateAsUpdate(a)), Y.encodeStateAsUpdate(b));
    const t = textOf(merged);
    expect(t).toContain("From A");
    expect(t).toContain("From B");
    expect(t).toContain("Base");
  });

  it("tells when the server knows edits the client lacks (inserts and deletes)", () => {
    const base = stateFromContent(doc("Base text"));
    const a = new Y.Doc();
    Y.applyUpdate(a, base);
    // client up to date
    expect(serverHasExtra(base, Y.encodeStateAsUpdate(a), Y.encodeStateVector(a))).toBe(false);
    // someone else inserted
    const b = new Y.Doc();
    Y.applyUpdate(b, base);
    const p = new Y.XmlElement("paragraph");
    b.getXmlFragment(YDOC_FIELD).push([p]);
    const withInsert = mergeState(base, Y.encodeStateAsUpdate(b));
    expect(serverHasExtra(withInsert, Y.encodeStateAsUpdate(a), Y.encodeStateVector(a))).toBe(true);
    // someone else only deleted (no clock change)
    const c = new Y.Doc();
    Y.applyUpdate(c, base);
    c.getXmlFragment(YDOC_FIELD).delete(0, 1);
    const withDelete = mergeState(base, Y.encodeStateAsUpdate(c));
    expect(serverHasExtra(withDelete, Y.encodeStateAsUpdate(a), Y.encodeStateVector(a))).toBe(true);
    // after the client got it, nothing extra
    Y.applyUpdate(a, withDelete);
    expect(serverHasExtra(withDelete, Y.encodeStateAsUpdate(a), Y.encodeStateVector(a))).toBe(false);
  });

  it("restores old content as a new edit that merges with live copies", () => {
    const v1 = stateFromContent(doc("Version one"));
    const live = new Y.Doc();
    Y.applyUpdate(live, v1);
    const p = new Y.XmlElement("paragraph");
    p.insert(0, [new Y.XmlText("Later edit")]);
    live.getXmlFragment(YDOC_FIELD).push([p]);
    const current = mergeState(v1, Y.encodeStateAsUpdate(live));
    const { state, update } = restoreState(current, doc("Version one"));
    expect(textOf(state)).not.toContain("Later edit");
    Y.applyUpdate(live, update);
    expect(textOf(Y.encodeStateAsUpdate(live))).not.toContain("Later edit");
    expect(textOf(Y.encodeStateAsUpdate(live))).toContain("Version one");
  });

  it("base64 round trip", () => {
    const u = new Uint8Array([0, 1, 2, 250, 255]);
    expect([...fromB64(toB64(u))]).toEqual([...u]);
  });
});

describe("docs html", () => {
  it("renders the editor schema and strips scripts", () => {
    const html = cleanHtml(
      docToHtml({
        type: "doc",
        content: [
          { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title <b>x</b>" }] },
          { type: "paragraph", content: [{ type: "text", text: "Link", marks: [{ type: "link", attrs: { href: "javascript:alert(1)" } }] }] },
          { type: "taskList", content: [{ type: "taskItem", attrs: { checked: true }, content: [para("Done")] }] },
          { type: "paragraph", content: [{ type: "mention", attrs: { id: "u1", label: "Ana", kind: "user" } }] },
          { type: "image", attrs: { src: "https://example.com/a.png", alt: "pic" } },
          { type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [para("H")] }] }] },
        ],
      }),
    );
    expect(html).toContain("<h2>Title &lt;b&gt;x&lt;/b&gt;</h2>");
    expect(html).not.toContain("javascript:");
    expect(html).toContain('data-type="taskItem"');
    expect(html).toContain("@Ana");
    expect(html).toContain('<img src="https://example.com/a.png"');
    expect(html).toContain("<table");
  });

  it("falls back to text for JSON that doesn't fit the schema", () => {
    const html = docToHtml({ type: "doc", content: [{ type: "weird", content: [{ type: "text", text: "Still here" }] }] });
    expect(html).toContain("Still here");
  });
});

describe("docs tree utils", () => {
  const rows = [
    { id: "a", parent_id: null, position: "a1", title: "A" },
    { id: "b", parent_id: null, position: "a0", title: "B" },
    { id: "c", parent_id: "a", position: "a0", title: "C" },
    { id: "d", parent_id: "missing", position: "a2", title: "D" },
  ];
  it("builds a sorted tree and lifts orphans to the top", () => {
    const tree = buildTree(rows);
    expect(tree.map((n) => n.id)).toEqual(["b", "a", "d"]);
    expect(tree[1]!.children.map((n) => n.id)).toEqual(["c"]);
  });
  it("flattens respecting collapsed nodes", () => {
    const tree = buildTree(rows);
    expect(flattenTree(tree, new Set()).map((n) => n.id)).toEqual(["b", "a", "c", "d"]);
    expect(flattenTree(tree, new Set(["a"])).map((n) => n.id)).toEqual(["b", "a", "d"]);
  });
  it("computes drop targets: before, after and inside", () => {
    const flat = flattenTree(buildTree(rows), new Set());
    expect(moveTarget(flat, "d", "a", "before")).toEqual({ parent_id: null, after_id: "b", before_id: "a" });
    expect(moveTarget(flat, "b", "c", "inside")).toEqual({ parent_id: "c", after_id: null, before_id: null });
    expect(moveTarget(flat, "b", "a", "after")).toEqual({ parent_id: null, after_id: "a", before_id: "d" });
    expect(moveTarget(flat, "a", "c", "inside")).toBeNull(); // into own child
  });
});
