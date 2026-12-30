import { RICH_TEXT_CLASS } from "@/components/editor/rich-text-styles";
import { cn } from "@/lib/utils";
import "katex/dist/katex.min.css";
import "@/components/editor/markdown-block.css";
import "./doc-blocks.css";

/** Docs typography on top of the shared rich-text look: roomier text, images, live cursors. */
export const DOC_CLASS = cn(
  RICH_TEXT_CLASS,
  // Body text a step softer than headings, so long pages are easier on the eyes.
  "text-[15px] leading-7 text-foreground/[0.88] [&_h1]:text-foreground [&_h2]:text-foreground [&_h3]:text-foreground [&_strong]:text-foreground",
  "[&_p]:my-2 [&_h1]:mt-8 [&_h1]:text-[1.6rem] [&_h2]:mt-7 [&_h2]:text-xl [&_h3]:mt-5 [&_h3]:text-[1.05rem]",
  // Tables get their look from RICH_TEXT_CLASS; pages give them more room.
  "[&_table]:my-4",
  "[&_img]:my-3 [&_img]:max-w-full [&_img]:rounded-md [&_img]:border [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-ring/40",
  "[&_.collaboration-carets__caret]:pointer-events-none [&_.collaboration-carets__caret]:relative [&_.collaboration-carets__caret]:-mx-px [&_.collaboration-carets__caret]:border-x [&_.collaboration-carets__caret]:break-normal",
  "[&_.collaboration-carets__label]:absolute [&_.collaboration-carets__label]:-top-[1.35em] [&_.collaboration-carets__label]:-left-px [&_.collaboration-carets__label]:rounded-[3px] [&_.collaboration-carets__label]:rounded-bl-none",
  "[&_.collaboration-carets__label]:px-1.5 [&_.collaboration-carets__label]:py-px [&_.collaboration-carets__label]:text-2xs [&_.collaboration-carets__label]:leading-normal [&_.collaboration-carets__label]:font-medium [&_.collaboration-carets__label]:whitespace-nowrap [&_.collaboration-carets__label]:text-white [&_.collaboration-carets__label]:select-none",
  // Task items (the node view's <li> has no data-type, so target the list's children).
  "[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0.5 [&_ul[data-type=taskList]>li]:flex [&_ul[data-type=taskList]>li]:items-start [&_ul[data-type=taskList]>li]:gap-2.5",
  "[&_ul[data-type=taskList]>li>label]:mt-[5px] [&_ul[data-type=taskList]>li>label]:shrink-0 [&_ul[data-type=taskList]>li>label]:select-none [&_ul[data-type=taskList]>li>div]:min-w-0 [&_ul[data-type=taskList]>li>div]:flex-1",
  "[&_ul[data-type=taskList]_input]:size-4 [&_ul[data-type=taskList]_input]:cursor-pointer [&_ul[data-type=taskList]_input]:accent-primary [&_ul[data-type=taskList]>li>div>p]:my-0.5",
  "[&_ul[data-type=taskList]>li[data-checked=true]>div]:text-muted-foreground [&_ul[data-type=taskList]>li[data-checked=true]>div]:line-through",
  // Placeholders and the block handle are styled in doc-editor.css (keyed off `wl-doc`).
  "wl-doc",
);

