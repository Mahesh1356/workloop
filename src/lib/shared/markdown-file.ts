export const MARKDOWN_FILE_NODE = "markdownFile";
export const MAX_MARKDOWN_PREVIEW_BYTES = 512 * 1024;

export function isMarkdownFile(name: string, mime: string) {
  return /\.(md|markdown)$/i.test(name) || /^(text\/(x-)?markdown)(;|$)/i.test(mime);
}

/** Large files remain downloadable attachments without loading into the editor. */
export async function readMarkdownSource(file: File): Promise<string | null> {
  if (file.size > MAX_MARKDOWN_PREVIEW_BYTES) return null;
  return file.text().then((text) => text.replace(/\r\n?/g, "\n"), () => null);
}

export function markdownFileUrl(id: unknown, publicToken?: string) {
  if (typeof id !== "string" || !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(id)) return null;
  return publicToken
    ? `/api/v1/public/docs/${encodeURIComponent(publicToken)}/files/${id}`
    : `/api/v1/files/${id}`;
}
