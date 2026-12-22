/**
 * Upload rules shared by the browser (early, friendly checks) and the API (the real checks).
 * Keep media kinds in sync with app.media_kind() in supabase/migrations/20261222050000_media.sql.
 */

export const MB = 1024 * 1024;
/** Images after browser compression. */
export const MAX_IMAGE_BYTES = 5 * MB;
/** Any other file (Supabase Free allows 50 MB per file). */
export const MAX_FILE_BYTES = 50 * MB;
/** Vercel caps a request body at about 4.5 MB: bigger files go straight to Storage with a one-time link. */
export const DIRECT_UPLOAD_OVER = 4 * MB;
/** Largest body our API accepts on PUT /uploads/:id. */
export const MAX_API_BODY = Math.floor(4.5 * MB);
export const IMAGE_MAX_WIDTH = 2560;
export const THUMB_WIDTH = 400;

export type MediaKind = "image" | "video" | "pdf" | "archive" | "design" | "document" | "other";

export const MEDIA_KINDS: { value: Exclude<MediaKind, "video">; label: string }[] = [
  { value: "image", label: "Images" },
  { value: "pdf", label: "PDFs" },
  { value: "document", label: "Documents" },
  { value: "archive", label: "Archives" },
  { value: "design", label: "Design files" },
  { value: "other", label: "Other" },
];

/** Raster images we resize and show inline. SVG is stored as a download only. */
export const RASTER_IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/bmp"]);

/** Types that are safe to show inline in the browser from Storage. Everything else is served as a download. */
const INLINE_MIMES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "image/bmp", "application/pdf"]);

const BLOCKED_EXT = /\.(html?|xhtml|xht|mhtml?|shtml|js|mjs|hta|svgz)$/i;
const BLOCKED_MIME = new Set([
  "text/html",
  "application/xhtml+xml",
  "text/javascript",
  "application/javascript",
  "application/x-javascript",
  "message/rfc822",
  "multipart/related",
]);
const VIDEO_EXT = /\.(mp4|m4v|mov|avi|mkv|webm|wmv|flv|mpeg|mpg|3gp|ogv)$/i;

export function extOf(name: string): string {
  const m = /\.([a-z0-9]{1,10})$/i.exec(name);
  return m ? m[1]!.toLowerCase() : "";
}

export function mediaKind(mime: string, name: string): MediaKind {
  const n = name.toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime.startsWith("video/")) return "video";
  if (mime === "application/pdf") return "pdf";
  if (/\.(zip|rar|7z|tar|gz|tgz|bz2|xz)$/.test(n)) return "archive";
  if (/\.(fig|sketch|psd|ai|xd|eps|indd|afdesign|afphoto|blend|dwg|dxf|cdr|procreate)$/.test(n)) return "design";
  if (mime.startsWith("text/") || /\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf|txt|md|csv|tsv|pages|numbers|key|json)$/.test(n)) return "document";
  return "other";
}

export function isVideo(mime: string, name: string) {
  return mime.startsWith("video/") || VIDEO_EXT.test(name);
}

/** Content type we store and serve. Risky or unknown types are stored as octet-stream so a browser never renders them. */
export function storageContentType(mime: string): string {
  return INLINE_MIMES.has(mime) ? mime : "application/octet-stream";
}

export function isInline(mime: string) {
  return INLINE_MIMES.has(mime);
}

export const VIDEO_MESSAGE =
  "Videos can't be uploaded yet. Upload it to YouTube, Loom, Google Drive or similar and paste the link instead.";

export type RuleInput = { fileName: string; size: number; mime: string; kind: "file" | "image" };

/** Returns a friendly error message, or null when the upload is allowed. */
export function checkUpload({ fileName, size, mime, kind }: RuleInput): string | null {
  const m = (mime || "application/octet-stream").toLowerCase();
  if (isVideo(m, fileName)) return VIDEO_MESSAGE;
  if (BLOCKED_MIME.has(m) || BLOCKED_EXT.test(fileName)) return "Web pages and scripts can't be uploaded. Zip the file first if you need to share it.";
  if (size <= 0) return "This file is empty.";
  if (kind === "image") {
    if (!RASTER_IMAGE_MIMES.has(m)) return "This image type isn't supported. Use PNG, JPEG, WebP or GIF.";
    if (size > MAX_IMAGE_BYTES) return "This image is still over 5 MB after compression. Please make it smaller (crop or resize it) and try again.";
  } else if (size > MAX_FILE_BYTES) {
    return "Files can be at most 50 MB. Please compress or split it, or share a link instead.";
  }
  return null;
}

/** Keep a readable, path-safe file name for the Storage key. */
export function safeFileName(name: string): string {
  const base = name.normalize("NFKD").replace(/[^\w.\- ]+/g, "").replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^[.-]+/, "");
  const trimmed = base.slice(-120);
  return trimmed || "file";
}

export function prettyBytes(n: number | null | undefined): string {
  const v = Number(n ?? 0);
  if (v < 1024) return `${v} B`;
  if (v < MB) return `${Math.round(v / 1024)} KB`;
  if (v < 1024 * MB) return `${(v / MB).toFixed(v < 10 * MB ? 1 : 0)} MB`;
  return `${Number((v / 1024 / MB).toFixed(2))} GB`;
}
