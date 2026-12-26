import { describe, expect, it } from "vitest";
import { orderByShortcuts, targetOf, type Shortcuts } from "@/components/app/shell/shortcuts";

const items = ["a", "b", "c", "d", "e"].map((id) => ({ id }));
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("orderByShortcuts", () => {
  it("puts starred first (in star order), then recent (latest first), then the rest as they came", () => {
    const s: Shortcuts = {
      starred: [{ kind: "project", id: "d", at: "1" }, { kind: "project", id: "b", at: "2" }, { kind: "space", id: "a", at: "3" }],
      recent: [{ kind: "project", id: "e", at: "9" }, { kind: "project", id: "b", at: "8" }, { kind: "project", id: "c", at: "7" }],
    };
    const { list, starred } = orderByShortcuts(items, "project", (x) => x.id, s);
    expect(ids(list)).toEqual(["d", "b", "e", "c", "a"]);
    expect([...starred]).toEqual(["d", "b"]);
  });

  it("left menu: starred first, then the rest A–Z, ignoring recently opened", () => {
    const named = [{ id: "a", n: "zeta" }, { id: "b", n: "Alpha" }, { id: "c", n: "beta 10" }, { id: "d", n: "beta 2" }, { id: "e", n: "gamma" }];
    const s: Shortcuts = { starred: [{ kind: "project", id: "e", at: "1" }], recent: [{ kind: "project", id: "a", at: "9" }] };
    const { list } = orderByShortcuts(named, "project", (x) => x.id, s, (x) => x.n);
    expect(ids(list)).toEqual(["e", "b", "d", "c", "a"]);
  });

  it("keeps the original order when nothing is starred or recent", () => {
    expect(ids(orderByShortcuts(items, "form", (x) => x.id, undefined).list)).toEqual(["a", "b", "c", "d", "e"]);
  });
});

describe("targetOf", () => {
  const id = "01a2b0bf-58e0-7e35-aaa0-f7b0584b32b9";
  const byKey = (k: string) => (k === "CPORT" ? "p1" : undefined);
  it("finds the project, doc space or form a page belongs to", () => {
    expect(targetOf("/p/CPORT/board", byKey)).toEqual({ kind: "project", id: "p1" });
    expect(targetOf("/p/cport", byKey)).toEqual({ kind: "project", id: "p1" });
    expect(targetOf(`/docs/${id}/page/x`, byKey)).toEqual({ kind: "space", id });
    expect(targetOf(`/forms/${id}`, byKey)).toEqual({ kind: "form", id });
  });
  it("ignores other pages and unknown projects", () => {
    expect(targetOf("/p/NOPE", byKey)).toBeNull();
    expect(targetOf("/docs", byKey)).toBeNull();
    expect(targetOf("/my-work", byKey)).toBeNull();
  });
});

import { groupByShortcuts } from "@/components/app/shell/shortcuts";

describe("groupByShortcuts", () => {
  it("splits into starred, recent and the rest with no duplicates", () => {
    const s: Shortcuts = {
      starred: [{ kind: "space", id: "c", at: "1" }, { kind: "space", id: "gone", at: "2" }],
      recent: [{ kind: "space", id: "c", at: "9" }, { kind: "space", id: "e", at: "8" }, { kind: "space", id: "a", at: "7" }],
    };
    const g = groupByShortcuts(items, "space", (x) => x.id, s, 1);
    expect(ids(g.starred)).toEqual(["c"]);
    expect(ids(g.recent)).toEqual(["e"]);
    expect(ids(g.rest)).toEqual(["a", "b", "d"]);
    expect(g.isStarred("c")).toBe(true);
  });
});
