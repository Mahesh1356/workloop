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

function htmlHasText(html: string) {
  return (
    html
      .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;|&#160;/g, " ")
      .trim().length > 0
  );
}
