/** Small converters between Tiptap JSON and plain Markdown-like text (for the AI connection). */

type Node = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: Node[]; marks?: { type: string; attrs?: Record<string, unknown> }[] };

function inline(nodes: Node[] | undefined): string {
  return (nodes ?? [])
    .map((n) => {
      if (n.type === "text") {
        let t = n.text ?? "";
        for (const m of n.marks ?? []) {
          if (m.type === "bold") t = `**${t}**`;
          else if (m.type === "italic") t = `_${t}_`;
          else if (m.type === "strike") t = `~~${t}~~`;
          else if (m.type === "underline") t = `<u>${t}</u>`;
          else if (m.type === "highlight") t = `==${t}==`;
          else if (m.type === "subscript") t = `~${t}~`;
          else if (m.type === "superscript") t = `^${t}^`;
          else if (m.type === "code") t = `\`${t}\``;
          else if (m.type === "link" && typeof m.attrs?.href === "string") t = `[${t}](${m.attrs.href})`;
        }
        return t;
      }
      if (n.type === "mention") return `${n.attrs?.kind === "item" ? "" : "@"}${String(n.attrs?.label ?? n.attrs?.id ?? "")}`;
      if (n.type === "hardBreak") return "\n";
      if (n.type === "inlineMath") return `$${String(n.attrs?.latex ?? "")}$`;
      if (n.type === "image") return `![${String(n.attrs?.alt || "image")}](${String(n.attrs?.src ?? "")})`;
      return inline(n.content);
    })
    .join("");
}

function block(n: Node, indent = ""): string {
  switch (n.type) {
    case "heading":
      return `${"#".repeat(Number(n.attrs?.level ?? 1))} ${inline(n.content)}`;
    case "paragraph":
      return indent + inline(n.content);
    case "bulletList":
      return (n.content ?? []).map((li) => listItem(li, `${indent}- `, indent)).join("\n");
    case "orderedList":
      return (n.content ?? []).map((li, i) => listItem(li, `${indent}${i + 1}. `, indent)).join("\n");
    case "taskList":
      return (n.content ?? []).map((li) => listItem(li, `${indent}- [${li.attrs?.checked ? "x" : " "}] `, indent)).join("\n");
    case "blockquote":
      return (n.content ?? []).map((c) => `> ${block(c)}`).join("\n");
    case "codeBlock":
      return "```" + String(n.attrs?.language ?? "") + "\n" + inline(n.content) + "\n```";
    case "horizontalRule":
      return "---";
    case "image":
      return `![${String(n.attrs?.alt || "image")}](${String(n.attrs?.src ?? "")})`;
    case "table":
      return table(n);
    case "blockMath":
      return `$$\n${String(n.attrs?.latex ?? "")}\n$$`;
    case "details": {
      const summary = n.content?.find((c) => c.type === "detailsSummary");
      const body = n.content?.find((c) => c.type === "detailsContent");
      const inner = (body?.content ?? []).map((c) => block(c)).join("\n\n");
      return `<details>\n<summary>${inline(summary?.content)}</summary>\n\n${inner}\n</details>`;
    }
    case "youtube":
      return `[YouTube video](${String(n.attrs?.src ?? "")})`;
    case "twitch":
      return `[Twitch video](${String(n.attrs?.src ?? "")})`;
    case "audio":
      return `[Audio](${String(n.attrs?.src ?? "")})`;
    default:
      return n.content ? n.content.map((c) => block(c, indent)).join("\n\n") : inline([n]);
  }
}

/** A Markdown table: the first row is the header, short rows are padded, "\\" and "|" in a cell are escaped. */
function table(n: Node): string {
  const rows = (n.content ?? []).map((row) =>
    (row.content ?? []).map((cell) =>
      (cell.content ?? [])
        .map((c) => inline(c.content))
        .filter(Boolean)
        .join(" ")
        .replace(/\n/g, " ")
        // Backslashes first, so a cell ending in "\\" can't turn the next "|" into text.
        .replace(/[\\|]/g, "\\$&"),
    ),
  );
  const width = Math.max(0, ...rows.map((r) => r.length));
  if (!rows.length || !width) return "";
  const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? "").join(" | ")} |`;
  return [line(rows[0]!), line(Array<string>(width).fill("---")), ...rows.slice(1).map(line)].join("\n");
}

function listItem(li: Node, bullet: string, indent: string): string {
  const [first, ...rest] = li.content ?? [];
  const head = bullet + (first ? inline(first.content) : "");
  const tail = rest.map((c) => block(c, indent + "  ")).filter(Boolean);
  return [head, ...tail].join("\n");
}

export function tiptapToText(doc: unknown): string {
  const d = doc as Node | null | undefined;
  if (!d || !Array.isArray(d.content)) return "";
  return d.content.map((n) => block(n)).filter((s) => s.length > 0).join("\n\n").trim();
}

/** Plain text or simple Markdown (headings, bullets, to-dos, paragraphs) to a Tiptap document. */
export function textToTiptap(text: string): { type: "doc"; content: Node[] } {
  const content: Node[] = [];
  const para = (t: string): Node => (t ? { type: "paragraph", content: [{ type: "text", text: t }] } : { type: "paragraph" });
  let list: { kind: "bulletList" | "taskList"; items: Node[] } | null = null;
  const flush = () => {
    if (list) content.push({ type: list.kind, content: list.items });
    list = null;
  };
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const task = /^\s*[-*] \[( |x|X)\] (.*)$/.exec(line);
    const bullet = /^\s*[-*] (.*)$/.exec(line);
    const heading = /^(#{1,3}) (.*)$/.exec(line);
    if (task) {
      if (list?.kind !== "taskList") { flush(); list = { kind: "taskList", items: [] }; }
      list!.items.push({ type: "taskItem", attrs: { checked: task[1] !== " " }, content: [para(task[2]!)] });
    } else if (bullet) {
      if (list?.kind !== "bulletList") { flush(); list = { kind: "bulletList", items: [] }; }
      list!.items.push({ type: "listItem", content: [para(bullet[1]!)] });
    } else {
      flush();
      if (heading) content.push({ type: "heading", attrs: { level: heading[1]!.length }, content: [{ type: "text", text: heading[2]! }] });
      else if (line.trim()) content.push(para(line));
    }
  }
  flush();
  return { type: "doc", content: content.length ? content : [{ type: "paragraph" }] };
}
