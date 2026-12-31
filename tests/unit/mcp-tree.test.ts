import { describe, expect, it } from "vitest";
import { API_ROUTES } from "@/lib/server/api-registry";
import { API_GROUPS, firstSentence, groupOf } from "@/lib/server/mcp-tree";

/** The AI connection's API reference as a tree: groups, then actions, then inputs. */
describe("AI connection API tree", () => {
  it("puts every action in a named group", () => {
    const lost = API_ROUTES.filter((r) => !groupOf(r.path)).map((r) => r.path);
    expect(lost).toEqual([]);
  });

  it("has unique group ids and no empty groups", () => {
    expect(new Set(API_GROUPS.map((g) => g.id)).size).toBe(API_GROUPS.length);
    for (const g of API_GROUPS)
      expect(
        API_ROUTES.some((r) => groupOf(r.path) === g),
        g.id,
      ).toBe(true);
  });

  it("sends project sub-pages to the right group", () => {
    expect(groupOf("/projects/[key]/items")?.id).toBe("tickets");
    expect(groupOf("/projects/[key]/statuses/[id]")?.id).toBe("project-setup");
    expect(groupOf("/projects/[key]/sprints")?.id).toBe("planning");
    expect(groupOf("/projects/[key]/views")?.id).toBe("views");
    expect(groupOf("/projects/[key]/members")?.id).toBe("projects");
    expect(groupOf("/projects")?.id).toBe("projects");
    expect(groupOf("/admin/people/[id]")?.id).toBe("people");
    expect(groupOf("/docs/[id]/content")?.id).toBe("docs");
  });

  it("keeps every group's answer small", () => {
    for (const g of API_GROUPS) {
      const chars = API_ROUTES.filter((r) => groupOf(r.path) === g)
        .flatMap((r) => r.methods.map((m) => r.path.length + firstSentence(m.doc).length + 30))
        .reduce((a, b) => a + b, 0);
      expect(chars, g.id).toBeLessThan(12_000);
    }
  });

  it("shortens a description to its first sentence", () => {
    expect(firstSentence("Create a page. It goes at the end.")).toBe("Create a page.");
    expect(firstSentence("No full stop")).toBe("No full stop");
  });
});
