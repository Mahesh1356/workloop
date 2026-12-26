import { describe, expect, it } from "vitest";
import { checkWql } from "@/lib/shared/wql/check";
import { parse, WqlError, type Clause } from "@/lib/shared/wql/parse";
import { resolveTime } from "@/lib/shared/wql/time";

const err = (src: string) => {
  try { checkWql(src); } catch (e) { if (e instanceof WqlError) return { message: e.message, word: src.slice(e.pos.start, e.pos.end) }; throw e; }
  throw new Error(`expected an error for: ${src}`);
};

describe("WQL parser (WL-31)", () => {
  it("reads a full query with AND, OR, NOT, brackets and ORDER BY", () => {
    const q = parse('project = APCOG AND (status != Done OR NOT labels IN (bug, "needs review")) AND due < now() + 7d ORDER BY priority DESC, created');
    expect(q.order).toEqual([
      { field: "priority", dir: "desc", pos: expect.any(Object) },
      { field: "created", dir: "asc", pos: expect.any(Object) },
    ]);
    expect(q.where?.type).toBe("and");
    const items = (q.where as { items: unknown[] }).items;
    expect(items).toHaveLength(3);
    const due = items[2] as Clause;
    expect(due.values[0]).toMatchObject({ kind: "func", name: "now", offset: "7d" });
  });

  it("reads values: keys, dates, relative times, numbers, quoted text, functions without spaces", () => {
    const c = (src: string) => (parse(src).where as Clause).values;
    expect(c("parent = WL-12")[0]).toMatchObject({ kind: "text", value: "WL-12" });
    expect(c("due >= 2026-12-31")[0]).toMatchObject({ kind: "text", value: "2026-12-31" });
    expect(c("updated > -7d")[0]).toMatchObject({ kind: "relative", value: "-7d" });
    expect(c("points >= 3")[0]).toMatchObject({ kind: "number", value: 3 });
    expect(c("created > now()-2w")[0]).toMatchObject({ kind: "func", name: "now", offset: "-2w" });
    expect(c('text ~ "can\'t log in"')[0]).toMatchObject({ kind: "text", value: "can't log in", quoted: true });
    expect(c("assignee in myTeams()")[0]).toMatchObject({ kind: "func", name: "myTeams" });
  });

  it("reads IS EMPTY, IS NOT EMPTY and = EMPTY", () => {
    expect((parse("assignee is empty").where as Clause).op).toBe("is empty");
    expect((parse("assignee IS NOT EMPTY").where as Clause).op).toBe("is not empty");
    expect((parse("sprint = EMPTY").where as Clause).op).toBe("is empty");
    expect((parse("sprint != null").where as Clause).op).toBe("is not empty");
  });

  it("an empty query, or only ORDER BY, is fine", () => {
    expect(parse("")).toEqual({ where: null, order: [] });
    expect(parse("order by updated desc").order[0]).toMatchObject({ field: "updated", dir: "desc" });
  });
});

describe("WQL checks (WL-31)", () => {
  it("tickets by default; kind picks docs or forms", () => {
    expect(checkWql("status = Done").kind).toBe("ticket");
    const d = checkWql('kind = doc AND text ~ "onboarding" AND space = Engineering');
    expect(d.kind).toBe("doc");
    expect((d.where as { items: Clause[] }).items.map((c) => c.field)).toEqual(["text", "space"]);
    expect(checkWql("kind = forms").where).toBeNull();
  });

  it("errors point at the wrong word and suggest a fix", () => {
    expect(err("asignee = me()")).toEqual({ message: 'Unknown field "asignee" for tickets. Did you mean assignee?', word: "asignee" });
    expect(err("status = Done assignee = me()")).toMatchObject({ word: "assignee" });
    expect(err("title = login").word).toBe("=");
    expect(err("points = high").message).toBe("points needs a number.");
    expect(err("due < tomorrow").message).toContain("2026-12-31");
    expect(err("assignee = whoever()").message).toBe("Unknown function whoever().");
    expect(err("status = now()").message).toBe("now() doesn't work with status.");
    expect(err('kind = doc AND assignee = me()').message).toContain("for docs");
    expect(err('status = Done OR kind = doc').message).toContain("at the start");
    expect(err("kind = sheet").message).toContain("ticket, doc or form");
    expect(err("(status = Done").message).toContain("never closed");
    expect(err('text ~ "open').message).toContain("closing quote");
    expect(err("status =").message).toContain("value is missing");
    expect(err("order by text").message).toBe("You can't sort by text.");
    expect(err("blocked = maybe").message).toContain("true or false");
  });

  it("accepts aliases from JQL", () => {
    expect(() => checkWql("issuetype = Bug AND summary ~ \"login\" AND fixVersion = v2 AND duedate < endOfWeek() ORDER BY duedate")).not.toThrow();
    expect(() => checkWql("assignee = currentUser() AND sprint in openSprints()")).not.toThrow();
  });
});

describe("WQL dates (WL-31)", () => {
  // Wed 23 Dec 2026, 22:30 UTC = Thu 24 Dec 04:00 in India.
  const now = new Date("2026-12-23T22:30:00Z");
  const fn = (name: string, offset: string | null = null) => ({ kind: "func" as const, name, args: [], offset, pos: { start: 0, end: 0 } });
  it("uses the person's time zone", () => {
    expect(resolveTime(fn("startOfDay"), "Asia/Kolkata", now)).toEqual({ day: "2026-12-24", at: "2026-12-23T18:30:00.000Z" });
    expect(resolveTime(fn("startOfDay"), "UTC", now).day).toBe("2026-12-23");
  });
  it("weeks start on Monday; months and years", () => {
    expect(resolveTime(fn("startOfWeek"), "UTC", now).day).toBe("2026-12-21");
    expect(resolveTime(fn("endOfWeek"), "UTC", now)).toEqual({ day: "2026-12-27", at: "2026-12-27T23:59:59.999Z" });
    expect(resolveTime(fn("startOfMonth"), "UTC", now).day).toBe("2026-12-01");
    expect(resolveTime(fn("endOfMonth"), "UTC", now).day).toBe("2026-12-31");
    expect(resolveTime(fn("endOfYear"), "UTC", now).day).toBe("2026-12-31");
  });
  it("adds and takes away time", () => {
    expect(resolveTime(fn("now", "7d"), "UTC", now).day).toBe("2026-12-30");
    expect(resolveTime({ kind: "relative", value: "-2w", pos: { start: 0, end: 0 } }, "UTC", now).day).toBe("2026-12-09");
    expect(resolveTime(fn("startOfWeek", "-1w"), "UTC", now).day).toBe("2026-12-14");
  });
  it("plain dates are local midnight", () => {
    expect(resolveTime({ kind: "text", value: "2026-12-31", quoted: false, pos: { start: 0, end: 0 } }, "Asia/Kolkata", now)).toEqual({ day: "2026-12-31", at: "2026-12-30T18:30:00.000Z" });
  });
});
