/**
 * WL-31: what the WQL editor needs while you type: colours for each piece of the query,
 * and suggestions for the word at the caret (fields, operators, values, functions, keywords).
 * Never throws: half-written queries are normal here.
 */
import { FIELDS, FUNCTIONS, KIND_FIELD, KIND_VALUES, OPS_FOR, findField, type FieldDef, type WqlKind } from "./fields";

export type PieceKind = "field" | "keyword" | "op" | "value" | "func" | "punct" | "space";
export type Piece = { kind: PieceKind; text: string; start: number; end: number };

type Lexeme = { t: "word" | "string" | "op" | "lparen" | "rparen" | "comma" | "other"; text: string; start: number; end: number; open?: boolean };

const OPS = ["!=", ">=", "<=", "!~", "=", ">", "<", "~"];
const KEYWORDS = new Set(["and", "or", "not", "in", "is", "empty", "null", "order", "by", "asc", "desc"]);

/** Forgiving tokens: an unclosed quote runs to the end, unknown characters become "other". */
function lex(src: string): Lexeme[] {
  const out: Lexeme[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    const start = i;
    if (c === '"' || c === "'") {
      i++;
      while (i < src.length && src[i] !== c) i += src[i] === "\\" ? 2 : 1;
      const open = i >= src.length;
      i = Math.min(src.length, i + 1);
      out.push({ t: "string", text: src.slice(start, i), start, end: i, open });
      continue;
    }
    if (c === "(") { out.push({ t: "lparen", text: c, start, end: ++i }); continue; }
    if (c === ")") { out.push({ t: "rparen", text: c, start, end: ++i }); continue; }
    if (c === ",") { out.push({ t: "comma", text: c, start, end: ++i }); continue; }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) { i += op.length; out.push({ t: "op", text: op, start, end: i }); continue; }
    const w = /^[\p{L}\p{N}_.@\-/:+]+/u.exec(src.slice(i));
    if (w) { i += w[0].length; out.push({ t: "word", text: w[0], start, end: i }); continue; }
    out.push({ t: "other", text: c, start, end: ++i });
  }
  return out;
}

const low = (s: string) => s.toLowerCase();
const isKw = (l: Lexeme | undefined, ...words: string[]) => !!l && l.t === "word" && words.includes(low(l.text));
const unquote = (s: string) => (/^["']/.test(s) ? s.slice(1, /["']$/.test(s) && s.length > 1 ? -1 : undefined) : s);

/** The target picked with kind = doc / form (tickets otherwise). */
export function kindOf(src: string): WqlKind {
  const m = /\b(?:kind|object)\s*=\s*["']?([a-z]+)/i.exec(src);
  return (m && KIND_VALUES[low(m[1])]) || "ticket";
}

/**
 * Where we are in the query: what the next word should be. Walks the tokens once, keeping track
 * of the last field (for values) and whether we're inside IN ( … ) or after ORDER BY.
 */
type State =
  | { expect: "field" }
  | { expect: "op"; field: string }
  | { expect: "value"; field: string; list?: boolean; afterIs?: boolean; afterIn?: boolean }
  | { expect: "join" }
  | { expect: "orderField" }
  | { expect: "orderDir" }
  | { expect: "by" };

function walk(toks: Lexeme[]): State {
  let s: State = { expect: "field" };
  let field = "";
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    switch (s.expect) {
      case "field":
        if (t.t === "lparen" || isKw(t, "not")) break;
        if (isKw(t, "order")) { s = { expect: "by" }; break; }
        field = unquote(t.text);
        s = { expect: "op", field };
        break;
      case "op":
        if (t.t === "op") s = { expect: "value", field };
        else if (isKw(t, "in")) s = { expect: "value", field, afterIn: true };
        else if (isKw(t, "not") && isKw(toks[i + 1], "in")) { i++; s = { expect: "value", field, afterIn: true }; }
        else if (isKw(t, "is")) {
          if (isKw(toks[i + 1], "not")) i++;
          s = { expect: "value", field, afterIs: true };
        }
        break;
      case "value":
        if (s.afterIn && t.t === "lparen") { s = { expect: "value", field, list: true }; break; }
        if (s.list) {
          if (t.t === "rparen") s = { expect: "join" };
          break; // values and commas inside the list
        }
        if (s.afterIs && isKw(t, "not")) break;
        // A function call: skip to its closing bracket.
        if (t.t === "word" && toks[i + 1]?.t === "lparen") {
          let depth = 0;
          for (i = i + 1; i < toks.length; i++) {
            if (toks[i].t === "lparen") depth++;
            else if (toks[i].t === "rparen" && --depth === 0) break;
          }
        }
        // "now() - 7d" / "+ 7d"
        if (toks[i + 1]?.t === "word" && (toks[i + 1].text === "-" || toks[i + 1].text === "+")) i += 2;
        else if (toks[i + 1]?.t === "word" && /^[-+]\d/.test(toks[i + 1].text) && toks[i].t === "rparen") i++;
        s = { expect: "join" };
        break;
      case "join":
        if (t.t === "rparen") break;
        if (isKw(t, "and", "or")) s = { expect: "field" };
        else if (isKw(t, "order")) s = { expect: "by" };
        break;
      case "by":
        if (isKw(t, "by")) s = { expect: "orderField" };
        break;
      case "orderField":
        s = { expect: "orderDir" };
        break;
      case "orderDir":
        if (t.t === "comma") s = { expect: "orderField" };
        break;
    }
  }
  return s;
}

/** Colours for the editor: one piece per token, plus the spaces between, covering the whole text. */
export function highlight(src: string): Piece[] {
  const toks = lex(src);
  const out: Piece[] = [];
  let at = 0;
  let prefix: Lexeme[] = [];
  for (const t of toks) {
    if (t.start > at) out.push({ kind: "space", text: src.slice(at, t.start), start: at, end: t.start });
    const st = walk(prefix);
    let kind: PieceKind;
    if (t.t === "op") kind = "op";
    else if (t.t === "lparen" || t.t === "rparen" || t.t === "comma" || t.t === "other") kind = "punct";
    else if (t.t === "word" && KEYWORDS.has(low(t.text)) && !(st.expect === "value" && !["empty", "null", "not"].includes(low(t.text)))) kind = "keyword";
    else if (st.expect === "field" || st.expect === "orderField") kind = "field";
    else if (st.expect === "op") kind = "keyword";
    else if (t.t === "word" && src[t.end] === "(") kind = "func";
    else kind = "value";
    out.push({ kind, text: t.text, start: t.start, end: t.end });
    at = t.end;
    prefix = [...prefix, t];
  }
  if (at < src.length) out.push({ kind: "space", text: src.slice(at), start: at, end: src.length });
  return out;
}

export type Suggestion = { label: string; insert: string; hint?: string; kind: "field" | "op" | "value" | "func" | "keyword" };
export type SuggestResult = { from: number; to: number; items: Suggestion[] };
/** Known values for a field (status names, people, labels…), given by the page. */
export type ValueSource = (field: FieldDef, kind: WqlKind) => { label: string; hint?: string }[];

const needsQuotes = (v: string) => !/^[\p{L}\p{N}_.@\-/:]+$/u.test(v) || KEYWORDS.has(low(v));
export const quoteValue = (v: string) => (needsQuotes(v) ? `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"` : v);

const STATIC_VALUES: Partial<Record<FieldDef["type"], string[]>> = {
  category: ["To do", "In progress", "Done"],
  priority: ["None", "Low", "Medium", "High", "Urgent"],
  bool: ["true", "false"],
  formstate: ["draft", "live"],
  access: ["workspace", "projects", "public"],
};

/** Suggestions for the word the caret is in (or right after). */
export function suggest(src: string, caret: number, values?: ValueSource, customFields: string[] = []): SuggestResult {
  const before = src.slice(0, caret);
  const toks = lex(before);
  const last = toks[toks.length - 1];
  // The word being typed: the last token, if the caret touches it and it's a word or an open string.
  const typing = last && last.end === caret && (last.t === "word" || (last.t === "string" && last.open)) ? last : null;
  const done = typing ? toks.slice(0, -1) : toks;
  const from = typing ? typing.start : caret;
  // Replace the rest of the word after the caret too.
  const rest = /^[\p{L}\p{N}_.@\-/:]*/u.exec(src.slice(caret))?.[0].length ?? 0;
  const to = caret + rest;
  const word = low(unquote(typing?.text ?? ""));
  const kind = kindOf(src);
  const st = walk(done);

  let items: Suggestion[] = [];
  const fieldItems = (orderOnly: boolean): Suggestion[] => [
    ...FIELDS[kind].filter((f) => !orderOnly || f.order).map((f) => ({ label: f.name, insert: f.name, hint: f.hint, kind: "field" as const })),
    ...(orderOnly ? [] : [{ label: KIND_FIELD.name, insert: KIND_FIELD.name, hint: KIND_FIELD.hint, kind: "field" as const }]),
    ...(kind === "ticket" && !orderOnly ? customFields.map((n) => ({ label: n, insert: `"${n}"`, hint: "Custom field", kind: "field" as const })) : []),
  ];

  switch (st.expect) {
    case "field":
      items = [...fieldItems(false), { label: "NOT", insert: "NOT", kind: "keyword" }];
      break;
    case "orderField":
      items = fieldItems(true);
      break;
    case "orderDir":
      items = [{ label: "DESC", insert: "DESC", kind: "keyword" }, { label: "ASC", insert: "ASC", kind: "keyword" }, { label: ",", insert: ",", hint: "Sort by another field", kind: "keyword" }];
      break;
    case "by":
      items = [{ label: "BY", insert: "BY", kind: "keyword" }];
      break;
    case "join":
      items = [{ label: "AND", insert: "AND", kind: "keyword" }, { label: "OR", insert: "OR", kind: "keyword" }, { label: "ORDER BY", insert: "ORDER BY", kind: "keyword" }];
      break;
    case "op": {
      const def = low(st.field) === "kind" || low(st.field) === "object" ? KIND_FIELD : findField(kind, st.field);
      const ops = def === KIND_FIELD ? ["="] : def ? OPS_FOR[def.type] : OPS_FOR.custom;
      items = ops.map((o) => ({ label: o.toUpperCase(), insert: o.toUpperCase(), kind: "op" as const }));
      break;
    }
    case "value": {
      if (st.afterIs) {
        items = [{ label: "EMPTY", insert: "EMPTY", kind: "keyword" }, { label: "NOT EMPTY", insert: "NOT EMPTY", kind: "keyword" }];
        break;
      }
      if (st.afterIn) {
        items = [{ label: "(", insert: "(", hint: "Start a list", kind: "keyword" }];
        break;
      }
      if (low(st.field) === "kind" || low(st.field) === "object") {
        items = ["ticket", "doc", "form"].map((v) => ({ label: v, insert: v, kind: "value" as const }));
        break;
      }
      const def = findField(kind, st.field) ?? ({ name: st.field, type: "custom", hint: "" } as FieldDef);
      const known = [
        ...(STATIC_VALUES[def.type] ?? []).map((label): { label: string; hint?: string } => ({ label })),
        ...(values?.(def, kind) ?? []),
      ];
      const funcs = FUNCTIONS.filter((f) => f.for.includes(def.type)).map((f) => ({ label: `${f.name}()`, insert: `${f.name}()`, hint: f.hint, kind: "func" as const }));
      const dates = def.type === "date" || def.type === "datetime"
        ? [{ label: "-7d", insert: "-7d", hint: "7 days ago", kind: "value" as const }, { label: "-4w", insert: "-4w", hint: "4 weeks ago", kind: "value" as const }]
        : [];
      items = [...funcs, ...known.map((v) => ({ label: v.label, insert: quoteValue(v.label), hint: v.hint, kind: "value" as const })), ...dates];
      break;
    }
  }

  // Best matches first: starts with the typed word, then contains it.
  if (word) {
    const starts = items.filter((s) => low(s.label).startsWith(word));
    const has = items.filter((s) => !low(s.label).startsWith(word) && low(s.label).includes(word));
    items = [...starts, ...has];
    // Nothing to suggest when the word is already complete and the only match.
    if (items.length === 1 && low(items[0].label) === word) items = [];
  }
  const seen = new Set<string>();
  items = items.filter((s) => (seen.has(s.insert) ? false : (seen.add(s.insert), true))).slice(0, 30);
  return { from, to, items };
}
