import { describe, expect, it } from "vitest";
import { buildPrompt, pageContext } from "@/components/ai/ask-ai";

describe("Ask AI", () => {
  it("knows the project or ticket from the page", () => {
    expect(pageContext("/p/wl/items/12")).toEqual({ project: "WL", ticket: "WL-12", where: "ticket WL-12" });
    expect(pageContext("/p/WEB/automations/abc")).toMatchObject({ project: "WEB", where: "the automations of project WEB" });
    expect(pageContext("/p/WEB/board")).toMatchObject({ project: "WEB", where: "project WEB" });
    expect(pageContext("/dashboard")).toEqual({ where: "my dashboards" });
    expect(pageContext("/settings")).toEqual({ where: "Workloop" });
  });

  it("asks the AI to use the connector and keep flows off", () => {
    const p = buildPrompt("  Close bugs when the PR merges  ", { where: "project WL" }, "https://work.example.com");
    expect(p).toContain("Workloop connector (my Workloop at https://work.example.com)");
    expect(p).toContain("switched off");
    expect(p.endsWith("Close bugs when the PR merges")).toBe(true);
  });
});
