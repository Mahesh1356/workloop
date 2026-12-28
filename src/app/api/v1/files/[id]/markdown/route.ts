import { z } from "zod";
import { notFound } from "@/lib/api/errors";
import { route } from "@/lib/api/route";
import { isMarkdownFile } from "@/lib/shared/markdown-file";
import { mediaError, readMarkdownFile } from "../../../uploads/_lib/files";

const params = z.object({ id: z.uuid() });

/** Read a Markdown preview with the same attachment access rules as downloads. */
export const GET = route({ params }, async ({ db, params }) => {
  const { data, error } = await db.from("attachments")
    .select("file_path,file_name,mime,size")
    .eq("id", params.id)
    .eq("status", "ready")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw mediaError(error);
  if (!data || !isMarkdownFile(data.file_name, data.mime)) throw notFound("Markdown file not found");
  return readMarkdownFile(db, data.file_path, Number(data.size));
});
