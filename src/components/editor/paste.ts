/**
 * Files to upload from a paste, or none when the paste is really text.
 *
 * Excel, Word, Numbers and Google Sheets put a picture of the copied cells on
 * the clipboard next to the text. Uploading that picture would replace the
 * text people meant to paste, so text wins whenever there is any. A
 * screenshot, or an image copied from a web page, carries no text and still
 * uploads.
 */
export function pastedFiles(data: DataTransfer | null): File[] {
  const files = Array.from(data?.files ?? []);
  if (!files.length || !data) return [];
  if (data.getData("text/plain").trim()) return [];
  const html = data.getData("text/html");
  if (html && htmlHasText(html)) return [];
  return files;
}

/**
 * Whether pasted HTML has any words in it. The browser's own parser reads it
 * (nothing runs, nothing is shown); style and script contents don't count.
 */
function htmlHasText(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("style, script, template, noscript").forEach((el) => el.remove());
  return (doc.body?.textContent ?? "").replace(/\u00a0/g, " ").trim().length > 0;
}
