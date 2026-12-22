import { RICH_TEXT_CLASS } from "@/components/editor/rich-text-editor";
import { cn } from "@/lib/utils";

/** Docs typography on top of the shared rich-text look: roomier text, tables, images, live cursors. */
export const DOC_CLASS = cn(
  RICH_TEXT_CLASS,
  "text-[15px] leading-7",
  "[&_p]:my-2 [&_h1]:mt-8 [&_h1]:text-[1.6rem] [&_h2]:mt-7 [&_h2]:text-xl [&_h3]:mt-5 [&_h3]:text-[1.05rem]",
  "[&_table]:my-4 [&_table]:w-full [&_table]:border-collapse [&_table]:text-sm [&_table]:table-fixed",
  "[&_td]:border [&_td]:px-2.5 [&_td]:py-1.5 [&_td]:align-top [&_th]:border [&_th]:bg-muted/60 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-left [&_th]:font-medium",
  "[&_td>p]:my-0 [&_th>p]:my-0 [&_.selectedCell]:bg-primary/10 [&_.tableWrapper]:overflow-x-auto",
  "[&_img]:my-3 [&_img]:max-w-full [&_img]:rounded-md [&_img]:border [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-primary",
  "[&_.collaboration-carets__caret]:pointer-events-none [&_.collaboration-carets__caret]:relative [&_.collaboration-carets__caret]:-mx-px [&_.collaboration-carets__caret]:border-x [&_.collaboration-carets__caret]:break-normal",
  "[&_.collaboration-carets__label]:absolute [&_.collaboration-carets__label]:-top-[1.35em] [&_.collaboration-carets__label]:-left-px [&_.collaboration-carets__label]:rounded-[3px] [&_.collaboration-carets__label]:rounded-bl-none",
  "[&_.collaboration-carets__label]:px-1.5 [&_.collaboration-carets__label]:py-px [&_.collaboration-carets__label]:text-[11px] [&_.collaboration-carets__label]:leading-normal [&_.collaboration-carets__label]:font-medium [&_.collaboration-carets__label]:whitespace-nowrap [&_.collaboration-carets__label]:text-white [&_.collaboration-carets__label]:select-none",
  // Task items (the node view's <li> has no data-type, so target the list's children).
  "[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0.5 [&_ul[data-type=taskList]>li]:flex [&_ul[data-type=taskList]>li]:items-start [&_ul[data-type=taskList]>li]:gap-2.5",
  "[&_ul[data-type=taskList]>li>label]:mt-[5px] [&_ul[data-type=taskList]>li>label]:shrink-0 [&_ul[data-type=taskList]>li>label]:select-none [&_ul[data-type=taskList]>li>div]:min-w-0 [&_ul[data-type=taskList]>li>div]:flex-1",
  "[&_ul[data-type=taskList]_input]:size-4 [&_ul[data-type=taskList]_input]:cursor-pointer [&_ul[data-type=taskList]_input]:accent-primary [&_ul[data-type=taskList]>li>div>p]:my-0.5",
  "[&_ul[data-type=taskList]>li[data-checked=true]>div]:text-muted-foreground [&_ul[data-type=taskList]>li[data-checked=true]>div]:line-through",
  "[&_.is-empty.is-editor-empty:first-child::before]:text-muted-foreground/60",
  "[&_p.is-empty:only-child::before]:pointer-events-none [&_p.is-empty:only-child::before]:float-left [&_p.is-empty:only-child::before]:h-0 [&_p.is-empty:only-child::before]:text-muted-foreground/60 [&_p.is-empty:only-child::before]:content-[attr(data-placeholder)]",
);

