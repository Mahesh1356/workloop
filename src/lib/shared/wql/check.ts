/**
 * Checks a parsed WQL query: picks what it searches (kind = ticket | doc | form, tickets by
 * default), and makes sure every field, operator and function fits. Errors point at the word.
 */
import { closest, findField, findFunc, FIELDS, KIND_FIELD, KIND_VALUES, OPS_FOR, type FieldDef, type WqlKind } from "./fields";
import { clauses, parse, WqlError, type Clause, type Node, type OrderBy, type Value } from "./parse";

export type CheckedClause = Clause & { def: FieldDef };
export type CheckedQuery = { kind: WqlKind; where: Node | null; order: (OrderBy & { def: FieldDef })[] };

const isKindClause = (n: Node) => n.type === "clause" && [KIND_FIELD.name, ...(KIND_FIELD.aliases ?? [])].includes(n.field.toLowerCase());

/** Parse and check. Throws WqlError with the place of the mistake. */
export function checkWql(src: string): CheckedQuery {
  const q = parse(src);
  let kind: WqlKind = "ticket";
  let where = q.where;

  // "kind = doc" may only sit at the top level, joined with AND.
  const top = where ? (where.type === "and" ? where.items : [where]) : [];
  const kinds = top.filter(isKindClause) as Clause[];
  for (const c of clauses(where)) {
    if (isKindClause(c) && !kinds.includes(c)) throw new WqlError("Put kind = … at the start, joined with AND.", c.fieldPos);
  }
  if (kinds.length > 1) throw new WqlError("Use kind only once.", kinds[1].fieldPos);
  if (kinds[0]) {
    const c = kinds[0];
    const v = c.values[0];
    if (c.op !== "=" || !v || v.kind !== "text") throw new WqlError("Write kind = ticket, kind = doc or kind = form.", c.opPos);
    const k = KIND_VALUES[v.value.toLowerCase()];
    if (!k) throw new WqlError(`Unknown kind "${v.value}". Use ticket, doc or form.`, v.pos);
    kind = k;
    const rest = top.filter((n) => n !== c);
    where = rest.length === 0 ? null : rest.length === 1 ? rest[0] : { type: "and", items: rest };
  }

  for (const c of clauses(where)) checkClause(kind, c);
  const order = q.order.map((o) => {
    const def = findField(kind, o.field);
    if (!def) throw unknownField(kind, o.field, o.pos);
    if (!def.order) throw new WqlError(`You can't sort by ${def.name}.`, o.pos);
    return { ...o, def };
  });
  return { kind, where, order };
}

function unknownField(kind: WqlKind, name: string, pos: { start: number; end: number }) {
  const guess = closest(name, FIELDS[kind].flatMap((f) => [f.name, ...(f.aliases ?? [])]));
  const what = kind === "ticket" ? "tickets" : kind === "doc" ? "docs" : "forms";
  return new WqlError(`Unknown field "${name}" for ${what}.${guess ? ` Did you mean ${guess}?` : ""}`, pos);
}

function checkClause(kind: WqlKind, c: Clause) {
  let def = findField(kind, c.field);
  // A name in quotes that isn't a built-in field is a custom field ("Customer" = Acme).
  if (!def && c.fieldQuoted && kind === "ticket") def = { name: c.field, type: "custom", hint: "Custom field" };
  if (!def) {
    const e = unknownField(kind, c.field, c.fieldPos);
    if (kind === "ticket" && !e.message.includes("Did you mean")) e.message += ` For a custom field, put its name in quotes: "${c.field}".`;
    throw e;
  }
  (c as CheckedClause).def = def;
  if (!OPS_FOR[def.type].includes(c.op)) {
    const ok = OPS_FOR[def.type].map((o) => o.toUpperCase()).join(", ");
    throw new WqlError(`${def.name} can't use ${c.op.toUpperCase()}. Use ${ok}.`, c.opPos);
  }
  for (const v of c.values) checkValue(def, v, c);
}

function checkValue(def: FieldDef, v: Value, c: Clause) {
  if (v.kind === "func") {
    const fn = findFunc(v.name);
    if (!fn) throw new WqlError(`Unknown function ${v.name}().`, v.pos);
    if (!fn.for.includes(def.type)) throw new WqlError(`${fn.name}() doesn't work with ${def.name}.`, v.pos);
    if (v.offset && !["date", "datetime"].includes(def.type)) throw new WqlError("Only dates can add or take away time.", v.pos);
    const list = fn.name === "myTeams" || fn.name.endsWith("Sprints");
    if (list && !["in", "not in", "=", "!="].includes(c.op)) throw new WqlError(`Use ${fn.name}() with IN or =.`, v.pos);
    return;
  }
  if (v.kind === "relative" && !["date", "datetime"].includes(def.type)) throw new WqlError(`${v.value} is a time; ${def.name} isn't a date.`, v.pos);
  if (def.type === "number" && v.kind !== "number") throw new WqlError(`${def.name} needs a number.`, v.pos);
  if (def.type === "bool" && !(v.kind === "text" && ["true", "false", "yes", "no"].includes(v.value.toLowerCase()))) {
    throw new WqlError(`${def.name} is true or false.`, v.pos);
  }
  if ((def.type === "date" || def.type === "datetime") && v.kind === "text" && !/^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2})?$/.test(v.value)) {
    throw new WqlError(`Write dates as 2026-12-31, or use now(), -7d, startOfWeek()…`, v.pos);
  }
  if ((def.type === "text" || def.type === "custom") && v.kind === "number") return;
  if (def.type === "text" && v.kind !== "text") throw new WqlError(`Put the words to find in quotes: ${def.name} ~ "…".`, v.pos);
}
