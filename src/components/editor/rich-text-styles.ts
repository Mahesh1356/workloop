import { cn } from "@/lib/utils";

export const RICH_TEXT_CLASS = cn(
  "text-sm leading-relaxed text-foreground break-words",
  "[&_img]:my-2 [&_img]:max-h-[480px] [&_img]:max-w-full [&_img]:rounded-md [&_img]:border [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-ring/40",
  "[&_.ProseMirror]:outline-none [&_.ProseMirror]:min-h-[inherit]",
  "[&_p]:my-1.5 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
  "[&_h1]:mt-5 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h1]:tracking-tight",
  "[&_h2]:mt-4 [&_h2]:mb-1.5 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:tracking-tight",
  "[&_h3]:mt-3 [&_h3]:mb-1 [&_h3]:text-base [&_h3]:font-semibold",
  "[&_ul]:my-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-0.5 [&_li>p]:my-0",
  "[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0.5",
  "[&_ul[data-type=taskList]>li]:flex [&_ul[data-type=taskList]>li]:items-start [&_ul[data-type=taskList]>li]:gap-2",
  "[&_ul[data-type=taskList]>li>label]:mt-[3px] [&_ul[data-type=taskList]>li>label]:shrink-0 [&_ul[data-type=taskList]>li>div]:flex-1",
  "[&_ul[data-type=taskList]>li_input]:size-3.5 [&_ul[data-type=taskList]>li_input]:accent-primary [&_ul[data-type=taskList]>li_input]:cursor-pointer",
  "[&_li[data-checked=true]>div]:text-muted-foreground [&_li[data-checked=true]>div]:line-through",
  // Quiet supporting colours from the theme: muted surfaces, grey lines, softer secondary text.
  "[&_blockquote]:my-2 [&_blockquote]:border-l-[3px] [&_blockquote]:border-foreground/15 [&_blockquote]:pl-3 [&_blockquote]:text-muted-foreground",
  "[&_code]:rounded [&_code]:border [&_code]:border-border/70 [&_code]:bg-muted [&_code]:px-1 [&_code]:py-px [&_code]:font-mono [&_code]:text-[0.85em] [&_code]:text-foreground/85",
  "[&_pre]:my-2 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:border [&_pre]:border-border/70 [&_pre]:bg-muted [&_pre]:p-3 [&_pre]:font-mono [&_pre]:text-xs [&_pre]:text-foreground/90 [&_pre_code]:border-0 [&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_a]:text-foreground [&_a]:underline [&_a]:underline-offset-2 [&_a]:decoration-muted-foreground/50 hover:[&_a]:decoration-foreground",
  "[&_hr]:my-4 [&_hr]:border-border",
  "[&_li::marker]:text-muted-foreground",
  "[&_table]:my-2 [&_table]:w-full [&_table]:border-collapse [&_table]:text-sm [&_table]:table-fixed [&_.tableWrapper]:overflow-x-auto",
  "[&_td]:border [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:align-top [&_th]:border [&_th]:bg-muted [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium [&_th]:text-muted-foreground",
  "[&_td>p]:my-0 [&_th>p]:my-0 [&_.selectedCell]:bg-accent",
  // @person and #ticket chips are coloured in globals.css (.wl-mention).
  "[&_p.is-editor-empty:first-child::before]:pointer-events-none [&_p.is-editor-empty:first-child::before]:float-left [&_p.is-editor-empty:first-child::before]:h-0",
  "[&_p.is-editor-empty:first-child::before]:text-muted-foreground/70 [&_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
);
