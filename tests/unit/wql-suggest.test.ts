import { describe, expect, it } from "vitest";
import { highlight, kindOf, quoteValue, suggest } from "@/lib/shared/wql/suggest";

const labels = (src: string, caret = src.length, vals: string[] = []) =>
  suggest(src, caret, () => vals.map((label) => ({ label })), ["Customer"]).items.map((i) => i.label);

describe("WQL editor helpers", () => {
  it("suggests fields, then operators, then values, then AND/OR", () => {
    expect(labels("")).toContain("status");
    expect(labels("sta")[0]).toBe("status");
    expect(labels("status ")).toEqual(["=", "!=", "IN", "NOT IN", "IS EMPTY", "IS NOT EMPTY"]);
    expect(labels("status = ", undefined, ["To do", "In review"])).toEqual(["To do", "In review"]);
    expect(labels('status = "In r', undefined, ["To do", "In review"])).toEqual(["In review"]);
    expect(labels('status = "In review" ')).toEqual(["AND", "OR", "ORDER BY"]);
    expect(labels("status = Done AND ass")[0]).toBe("assignee");
  });

  it("knows functions, lists, IS and ORDER BY", () => {
    expect(labels("assignee = ")).toContain("me()");
    expect(labels("created >= ")).toContain("startOfWeek()");
    expect(labels("sprint in ")).toEqual(["("]);
    expect(labels("labels in (ios, ", undefined, ["ios", "crash"])).toContain("crash");
    expect(labels("labels in (ios) ")).toEqual(["AND", "OR", "ORDER BY"]);
    expect(labels("assignee is ")).toEqual(["EMPTY", "NOT EMPTY"]);
    expect(labels("created >= now() ")).toEqual(["AND", "OR", "ORDER BY"]);
    expect(labels("status = Done ORDER BY ")).toContain("priority");
    expect(labels("status = Done ORDER BY priority ")).toContain("DESC");
    expect(labels("Cust")).toContain("Customer");
  });

  it("switches fields with kind = doc and replaces the whole word", () => {
    expect(kindOf("kind = doc AND x")).toBe("doc");
    expect(labels("kind = doc AND ")).toContain("space");
    expect(labels("kind = doc AND ")).not.toContain("assignee");
    const r = suggest("statu = Done", 3);
    expect(r).toMatchObject({ from: 0, to: 5 });
    expect(quoteValue("In review")).toBe('"In review"');
    expect(quoteValue("ios")).toBe("ios");
  });

  it("colours fields, keywords, operators and values", () => {
    const p = highlight('status = "In review" AND assignee in (me()) ORDER BY created DESC').filter((x) => x.kind !== "space");
    expect(p.map((x) => `${x.kind}:${x.text}`)).toEqual([
      "field:status", "op:=", 'value:"In review"', "keyword:AND", "field:assignee", "keyword:in", "punct:(", "func:me", "punct:(", "punct:)", "punct:)",
      "keyword:ORDER", "keyword:BY", "field:created", "keyword:DESC",
    ]);
    expect(highlight('title ~ "unclosed').map((x) => x.text).join("")).toBe('title ~ "unclosed');
  });
});
