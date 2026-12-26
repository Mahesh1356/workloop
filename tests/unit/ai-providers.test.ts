import { describe, expect, it } from "vitest";
import { AI_KIND_LABEL, AI_PROVIDERS, AI_SCOPE_LABEL, OTHER_AI_PROVIDER } from "@/lib/shared/ai-apps";

describe("AI apps grouped by maker", () => {
  const all = [...AI_PROVIDERS, OTHER_AI_PROVIDER];
  const apps = all.flatMap((p) => p.surfaces.map((s) => s.app));

  it("lists every app with setup steps exactly once", () => {
    expect([...apps].sort()).toEqual(["antigravity", "chatgpt", "claude", "claude-code", "codex", "cursor", "other", "vscode"]);
    expect(new Set(apps).size).toBe(apps.length);
  });

  it("puts Claude's chat apps and Claude Code on one Claude card", () => {
    const claude = AI_PROVIDERS.find((p) => p.id === "claude")!;
    expect(claude.surfaces.map((s) => s.app)).toEqual(["claude", "claude-code"]);
    expect(claude.surfaces.map((s) => s.kind)).toEqual(["chat", "coding"]);
  });

  it("gives every way to connect a kind and a scope with words to show", () => {
    for (const s of all.flatMap((p) => p.surfaces)) {
      expect(AI_KIND_LABEL[s.kind]).toBeTruthy();
      expect(AI_SCOPE_LABEL[s.scope]).toBeTruthy();
    }
    // Every AI app today is personal: each person connects their own.
    expect(all.flatMap((p) => p.surfaces).every((s) => s.scope === "personal")).toBe(true);
  });

  it("has unique card ids", () => {
    expect(new Set(all.map((p) => p.id)).size).toBe(all.length);
  });
});

describe("ChatGPT and Codex", () => {
  it("puts ChatGPT and Codex on one ChatGPT card", () => {
    const p = AI_PROVIDERS.find((x) => x.id === "chatgpt")!;
    expect(p.surfaces.map((s) => [s.app, s.kind])).toEqual([["chatgpt", "chat"], ["codex", "coding"]]);
  });
});
