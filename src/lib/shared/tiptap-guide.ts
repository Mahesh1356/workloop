/**
 * How to write rich text as Tiptap JSON, for AI apps using the API: docs pages, ticket
 * descriptions and comments. Shown in the AI connection's inputs (api_reference), so it lists
 * exactly the blocks and marks the editors understand. Keep it in step with
 * src/components/editor/schema.ts.
 */
export const TIPTAP_GUIDE =
  'Tiptap JSON: {"type":"doc","content":[blocks]}. Blocks: paragraph, heading (attrs.level 1-3), bulletList and orderedList (of listItem), taskList (of taskItem, attrs.checked), codeBlock (attrs.language), blockquote, horizontalRule, table (of tableRow, of tableHeader or tableCell, each holding paragraphs). Text is {"type":"text","text":"..."} with optional marks: bold, italic, strike, underline, code, link (attrs.href). Example: {"type":"paragraph","content":[{"type":"text","text":"Status: "},{"type":"text","text":"done","marks":[{"type":"bold"}]}]}.';

/** The note the AI connection's text tools add: what their text carries, and where formatting goes instead. */
export const PLAIN_TEXT_NOTE =
  "Text supports headings (#, ##, ###), bullets (- ) and to-dos (- [ ] ) only; other Markdown such as **bold**, `code`, links and tables shows as typed.";
