import "server-only";
import { z } from "zod";
import { checkUpload } from "@/lib/shared/file-rules";

const maxBytes = 2 * 1024 * 1024;
const formats = ["image/png", "image/jpeg", "image/webp", "image/gif"] as const;
const inputs = z.array(z.object({
  file_name: z.string().trim().min(1).max(200),
  mime_type: z.enum(formats),
  base64: z.string().min(1).max(4 * Math.ceil(maxBytes / 3)),
  alt_text: z.string().max(500).optional(),
})).max(4);

export const mcpImagesSchema = z.toJSONSchema(inputs, { io: "input" });
delete mcpImagesSchema.$schema;

export function parseMcpImages(value: unknown) {
  const parsed = inputs.safeParse(value === undefined ? [] : value);
  if (!parsed.success) throw new Error("Give up to four PNG, JPEG, WebP or GIF images with file_name, mime_type and base64.");
  let total = 0;
  return parsed.data.map(({ file_name, mime_type, base64, alt_text }) => {
    const bytes = Buffer.from(base64, "base64");
    total += bytes.length;
    if (total > maxBytes) throw new Error("Images can be at most 2 MB combined per create call.");
    const canonical = bytes.toString("base64");
    if (!bytes.length || (base64 !== canonical && base64 !== canonical.replace(/=+$/, ""))) {
      throw new Error(`Invalid base64 for "${file_name}". Send the image bytes as standard base64.`);
    }
    const problem = checkUpload({ fileName: file_name, size: bytes.length, mime: mime_type, kind: "image" });
    if (problem) throw new Error(`${file_name}: ${problem}`);
    const isExpectedFormat = {
      "image/png": () => bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
      "image/jpeg": () => bytes.subarray(0, 3).toString("hex") === "ffd8ff",
      "image/webp": () => bytes.toString("latin1", 0, 4) === "RIFF" && bytes.toString("latin1", 8, 12) === "WEBP",
      "image/gif": () => ["GIF87a", "GIF89a"].includes(bytes.toString("latin1", 0, 6)),
    };
    if (!isExpectedFormat[mime_type]()) throw new Error(`"${file_name}" does not match its image type.`);
    return { fileName: file_name, mime: mime_type, bytes, alt: alt_text ?? null };
  });
}
