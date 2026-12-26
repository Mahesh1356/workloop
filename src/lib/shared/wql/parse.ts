/**
 * WQL (Workloop Query Language): one line of text that finds tickets, docs or forms, like Jira's JQL.
 *
 *   status != Done AND assignee = me() AND due < now() + 7d ORDER BY priority DESC
 *   kind = doc AND text ~ "onboarding"
 *
 * This file turns the text into a tree and reports mistakes with their place in the text.
 * Field names are checked against the list in fields.ts; the server turns the tree into a query.
 */

export type Pos = { start: number; end: number };

export class WqlError extends Error {
  constructor(message: string, readonly pos: Pos) {
    super(message);
    this.name = "WqlError";
  }
}

/* ------------------------------------------------------------------ tokens */

export type TokKind = "word" | "string" | "number" | "op" | "lparen" | "rparen" | "comma" | "plus" | "minus" | "eof";
export type Token = { kind: TokKind; text: string; value: string; pos: Pos };

const OPS = ["!=", ">=", "<=", "!~", "=", ">", "<", "~"];

export function tokenize(src: string): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const start = i;
    if (c === '"' || c === "'") {
      let v = "";
      i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === "\\" && i + 1 < src.length) { v += src[i + 1]; i += 2; continue; }
        v += src[i++];
      }
      if (i >= src.length) throw new WqlError("This text is missing its closing quote.", { start, end: src.length });
      i++;
      out.push({ kind: "string", text: src.slice(start, i), value: v, pos: { start, end: i } });
      continue;
    }
    if (c === "(") { out.push({ kind: "lparen", text: c, value: c, pos: { start, end: ++i } }); continue; }
    if (c === ")") { out.push({ kind: "rparen", text: c, value: c, pos: { start, end: ++i } }); continue; }
    if (c === ",") { out.push({ kind: "comma", text: c, value: c, pos: { start, end: ++i } }); continue; }
    if (c === "+") { out.push({ kind: "plus", text: c, value: c, pos: { start, end: ++i } }); continue; }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) { i += op.length; out.push({ kind: "op", text: op, value: op, pos: { start, end: i } }); continue; }
    // A minus starts a relative time ("-7d") or a negative number when a digit follows; else it's arithmetic.
    if (c === "-" && !/\d/.test(src[i + 1] ?? "")) { out.push({ kind: "minus", text: c, value: c, pos: { start, end: ++i } }); continue; }
    if (/[-\d]/.test(c)) {
      const m = /^-?\d+(\.\d+)?([wdhm])?(?![\p{L}\p{N}_.@\-/:])/u.exec(src.slice(i));
      if (m) {
        i += m[0].length;
        out.push({ kind: m[2] ? "word" : "number", text: m[0], value: m[0], pos: { start, end: i } });
        continue;
      }
    }
    // Bare words: field names, keywords, keys (WL-12), dates (2026-12-31), emails, names.
    const w = /^[\p{L}\p{N}_.@\-/:]+/u.exec(src.slice(i));
    if (w) {
      i += w[0].length;
      out.push({ kind: "word", text: w[0], value: w[0], pos: { start, end: i } });
      continue;
    }
    throw new WqlError(`"${c}" isn't allowed here.`, { start, end: start + 1 });
  }
  out.push({ kind: "eof", text: "", value: "", pos: { start: src.length, end: src.length } });
  return out;
}

/* ------------------------------------------------------------------ tree */

/** A value: text, a number, a function like me() or now() - 7d, or a relative time like -7d. */
export type Value =
  | { kind: "text"; value: string; quoted: boolean; pos: Pos }
  | { kind: "number"; value: number; pos: Pos }
  | { kind: "func"; name: string; args: Value[]; offset: string | null; pos: Pos }
  | { kind: "relative"; value: string; pos: Pos };

export type Operator = "=" | "!=" | ">" | ">=" | "<" | "<=" | "~" | "!~" | "in" | "not in" | "is empty" | "is not empty";

export type Clause = { type: "clause"; field: string; fieldPos: Pos; fieldQuoted?: boolean; op: Operator; opPos: Pos; values: Value[] };
export type Node = Clause | { type: "and" | "or"; items: Node[] } | { type: "not"; item: Node };
export type OrderBy = { field: string; dir: "asc" | "desc"; pos: Pos };
export type Query = { where: Node | null; order: OrderBy[] };

const KEYWORDS = new Set(["and", "or", "not", "in", "is", "empty", "null", "order", "by", "asc", "desc"]);
const isKw = (t: Token, kw: string) => t.kind === "word" && t.value.toLowerCase() === kw;

export function parse(src: string): Query {
  const toks = tokenize(src);
  let p = 0;
  const peek = (o = 0) => toks[Math.min(p + o, toks.length - 1)];
  const next = () => toks[p++];
  const fail = (msg: string, t = peek()): never => {
    throw new WqlError(msg, t.kind === "eof" ? { start: Math.max(0, src.length - 1), end: src.length } : t.pos);
  };

  const value = (): Value => {
    const t = peek();
    if (t.kind === "string") { next(); return { kind: "text", value: t.value, quoted: true, pos: t.pos }; }
    if (t.kind === "number") { next(); return { kind: "number", value: Number(t.value), pos: t.pos }; }
    if (t.kind === "word") {
      if (/^-?\d+[wdhm]$/.test(t.value)) { next(); return { kind: "relative", value: t.value, pos: t.pos }; }
      if (KEYWORDS.has(t.value.toLowerCase()) && !["empty", "null"].includes(t.value.toLowerCase())) fail(`Expected a value, not "${t.text}".`);
      next();
      if (peek().kind === "lparen") {
        next();
        const args: Value[] = [];
        if (peek().kind !== "rparen") {
          args.push(value());
          while (peek().kind === "comma") { next(); args.push(value()); }
        }
        const close = peek();
        if (close.kind !== "rparen") fail(`${t.text}( is missing its closing bracket.`);
        next();
        let offset: string | null = null;
        let end = close.pos.end;
        if (peek().kind === "word" && /^-\d+[wdhm]$/.test(peek().value)) {
          // "now()-7d" written without spaces.
          const amount = next();
          offset = amount.value;
          end = amount.pos.end;
        } else if (peek().kind === "plus" || peek().kind === "minus") {
          const sign = next().kind === "plus" ? "" : "-";
          const amount = peek();
          if (amount.kind !== "word" || !/^\d+[wdhm]$/.test(amount.value)) fail("Add or take away a time like 7d, 2w, 3h or 30m.");
          next();
          offset = sign + amount.value;
          end = amount.pos.end;
        }
        return { kind: "func", name: t.value, args, offset, pos: { start: t.pos.start, end } };
      }
      return { kind: "text", value: t.value, quoted: false, pos: t.pos };
    }
    return fail(t.kind === "eof" ? "The query ends too early: a value is missing." : `Expected a value, not "${t.text}".`);
  };

  const clause = (): Clause => {
    const f = peek();
    if (f.kind !== "word" && f.kind !== "string") fail(f.kind === "eof" ? "The query ends too early: a field is missing." : `Expected a field name, not "${f.text}".`);
    if (f.kind === "word" && KEYWORDS.has(f.value.toLowerCase())) fail(`Expected a field name, not "${f.text}".`);
    next();
    const o = peek();
    let op: Operator;
    let opPos = o.pos;
    if (o.kind === "op") { next(); op = o.value as Operator; }
    else if (isKw(o, "in")) { next(); op = "in"; }
    else if (isKw(o, "not") && isKw(peek(1), "in")) { next(); opPos = { start: o.pos.start, end: next().pos.end }; op = "not in"; }
    else if (isKw(o, "is")) {
      next();
      let neg = false;
      if (isKw(peek(), "not")) { next(); neg = true; }
      const e = peek();
      if (!isKw(e, "empty") && !isKw(e, "null")) fail(`After "is", write EMPTY or NOT EMPTY.`);
      next();
      return { type: "clause", field: f.value, fieldPos: f.pos, fieldQuoted: f.kind === "string", op: neg ? "is not empty" : "is empty", opPos: { start: o.pos.start, end: e.pos.end }, values: [] };
    } else {
      return fail(o.kind === "eof" ? `"${f.text}" needs an operator, like = or ~.` : `Expected an operator after "${f.text}" (= != > < ~ IN IS), not "${o.text}".`);
    }
    if (op === "in" || op === "not in") {
      if (peek().kind !== "lparen") {
        // "assignee in myTeams()": a function that gives a list.
        if (peek().kind === "word" && peek(1).kind === "lparen") return { type: "clause", field: f.value, fieldPos: f.pos, fieldQuoted: f.kind === "string", op, opPos, values: [value()] };
        fail(`Put the values for ${op.toUpperCase()} in brackets, like (a, b).`);
      }
      next();
      const values = [value()];
      while (peek().kind === "comma") { next(); values.push(value()); }
      if (peek().kind !== "rparen") fail("The list is missing its closing bracket.");
      next();
      return { type: "clause", field: f.value, fieldPos: f.pos, fieldQuoted: f.kind === "string", op, opPos, values };
    }
    const v = value();
    if ((v.kind === "text" && !v.quoted && ["empty", "null"].includes(v.value.toLowerCase()))) {
      return { type: "clause", field: f.value, fieldPos: f.pos, fieldQuoted: f.kind === "string", op: op === "!=" ? "is not empty" : "is empty", opPos, values: [] };
    }
    return { type: "clause", field: f.value, fieldPos: f.pos, fieldQuoted: f.kind === "string", op, opPos, values: [v] };
  };

  const primary = (): Node => {
    if (peek().kind === "lparen") {
      const open = next();
      const n = or();
      if (peek().kind !== "rparen") fail("A bracket opened here is never closed.", open);
      next();
      return n;
    }
    return clause();
  };
  const not = (): Node => {
    if (isKw(peek(), "not")) { next(); return { type: "not", item: not() }; }
    return primary();
  };
  const and = (): Node => {
    const items = [not()];
    while (isKw(peek(), "and")) { next(); items.push(not()); }
    return items.length === 1 ? items[0] : { type: "and", items };
  };
  const or = (): Node => {
    const items = [and()];
    while (isKw(peek(), "or")) { next(); items.push(and()); }
    return items.length === 1 ? items[0] : { type: "or", items };
  };

  let where: Node | null = null;
  if (!(peek().kind === "eof" || isKw(peek(), "order"))) where = or();
  const order: OrderBy[] = [];
  if (isKw(peek(), "order")) {
    next();
    if (!isKw(peek(), "by")) fail('Write "ORDER BY" followed by a field.');
    next();
    do {
      if (order.length) next();
      const f = peek();
      if (f.kind !== "word" && f.kind !== "string") fail("ORDER BY needs a field name.");
      next();
      let dir: "asc" | "desc" = "asc";
      let end = f.pos.end;
      if (isKw(peek(), "asc") || isKw(peek(), "desc")) { const d = next(); dir = d.value.toLowerCase() as "asc" | "desc"; end = d.pos.end; }
      order.push({ field: f.value, dir, pos: { start: f.pos.start, end } });
    } while (peek().kind === "comma");
  }
  if (peek().kind !== "eof") {
    const t = peek();
    fail(where && (t.kind === "word" || t.kind === "string") ? `Join conditions with AND or OR (before "${t.text}").` : `"${t.text}" isn't expected here.`);
  }
  return { where, order };
}

/** Every clause in the tree, in order. */
export function clauses(n: Node | null): Clause[] {
  if (!n) return [];
  if (n.type === "clause") return [n];
  if (n.type === "not") return clauses(n.item);
  return n.items.flatMap(clauses);
}
