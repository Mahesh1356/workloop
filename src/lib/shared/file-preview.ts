import { extOf, RASTER_IMAGE_MIMES } from "./file-rules";

export const MAX_PREVIEW_BYTES = 4 * 1024 * 1024;
const attachmentPath = /^\/api\/v1\/files\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})$/i;
const officeExtensions = new Set(["doc", "docx", "xls", "xlsx", "ppt", "pptx"]);

export function previewAttachmentId(pathname: string) {
  return attachmentPath.exec(pathname)?.[1];
}

export function previewKind(name: string, contentType: string) {
  const mime = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  const ext = extOf(name);
  const generic = !mime || mime === "application/octet-stream";
  if (RASTER_IMAGE_MIMES.has(mime)) return "image";
  if (mime === "application/pdf" || (generic && ext === "pdf")) return "pdf";
  if (mime === "text/markdown" || mime === "text/x-markdown" || ((generic || mime === "text/plain") && (ext === "md" || ext === "markdown"))) return "markdown";
  if (mime === "text/csv" || ((generic || mime === "text/plain") && ext === "csv")) return "csv";
  if (mime === "text/plain" || (generic && ext === "txt")) return "text";
  return null;
}

export function previewLink(href: string, origin: string, label: string) {
  try {
    const url = new URL(href, origin);
    if (url.username || url.password) return null;
    if (url.origin === origin && previewAttachmentId(url.pathname)) {
      if (url.searchParams.has("download") || url.searchParams.has("thumb")) return null;
      return { href: url.pathname, label: label || "Attachment", local: true, supported: true };
    }
    if (url.protocol !== "https:" || url.origin === origin) return null;
    const name = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    const ext = extOf(name);
    const supported = /^(pdf|png|jpe?g|webp|gif|avif|bmp|md|markdown|txt|csv)$/.test(ext);
    const provider = /^(drive|docs)\.google\.com$/.test(url.hostname) || /(^|\.)sharepoint\.com$/.test(url.hostname) || /^(www\.)?dropbox\.com$/.test(url.hostname);
    if (!supported && !provider && !officeExtensions.has(ext)) return null;
    return { href: url.href, label: label || name || "Linked file", local: false, supported };
  } catch {
    return null;
  }
}
