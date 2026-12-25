"use client";

import { useSyncExternalStore } from "react";
import { CircleHelp, ImagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/** Event the doc editor listens to for opening its image file chooser (detail = doc id). */
export const PICK_IMAGE_EVENT = "wl-doc-pick-image";

export function pickDocImage(docId: string) {
  window.dispatchEvent(new CustomEvent(PICK_IMAGE_EVENT, { detail: docId }));
}

const noop = () => () => {};
function useIsMac() {
  return useSyncExternalStore(
    noop,
    () =>
      /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent),
    () => true,
  );
}

/** Header button: opens the file chooser and uploads into the page at the cursor. */
export function InsertImageButton({ docId }: { docId: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="hidden size-8 md:inline-flex"
          aria-label="Insert image"
          onClick={() => pickDocImage(docId)}
        >
          <ImagePlus />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Insert image</TooltipContent>
    </Tooltip>
  );
}

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      {keys.map((k, i) => (
        <kbd
          key={i}
          className="inline-flex h-5 min-w-5 items-center justify-center rounded border bg-muted/50 px-1 font-mono text-[11px] text-muted-foreground"
        >
          {k}
        </kbd>
      ))}
    </span>
  );
}

/** Header "?" popover listing what you can type in a page. */
export function DocShortcutsButton() {
  const mac = useIsMac();
  const mod = mac ? "⌘" : "Ctrl";
  const shift = mac ? "⇧" : "Shift";
  const groups: { title: string; rows: [string, string[]][] }[] = [
    {
      title: "Insert",
      rows: [
        ["Blocks menu", ["/"]],
        ["Mention someone", ["@"]],
        ["Link a ticket", ["#"]],
        ["Emoji", [":", "name"]],
        ["Image or file", ["Paste or drop"]],
        ["YouTube or Twitch video", ["Paste the link"]],
        ["Inline formula", ["$$", "x", "$$"]],
        ["Formula on its own line", ["$$$", "x", "$$$"]],
      ],
    },
    {
      title: "Format",
      rows: [
        ["Bold", [mod, "B"]],
        ["Italic", [mod, "I"]],
        ["Underline", [mod, "U"]],
        ["Highlight", [mod, shift, "H"]],
        ["Subscript / superscript", [mod, ", / ."]],
        ["Align left / centre / right", [mod, shift, "L / E / R"]],
        ["Link (text selected)", [mod, "K"]],
        ["Numbered list", [mod, shift, "7"]],
        ["Bulleted list", [mod, shift, "8"]],
      ],
    },
    {
      title: "Type at the start of a line",
      rows: [
        ["Heading 1 / 2 / 3", ["#", "##", "###"]],
        ["Bulleted list", ["-"]],
        ["Numbered list", ["1."]],
        ["Checklist", ["[]"]],
        ["Quote", [">"]],
        ["Code block", ["```"]],
        ["Divider", ["---"]],
      ],
    },
    {
      title: "Edit",
      rows: [
        ["Undo", [mod, "Z"]],
        ["Redo", [mod, shift, "Z"]],
        ["Find and replace", [mod, "F"]],
        ["Smart quotes, dashes, arrows", ["Just type"]],
      ],
    },
  ];
  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="hidden size-8 md:inline-flex"
              aria-label="Editor shortcuts"
            >
              <CircleHelp />
            </Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Shortcuts</TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        className="max-h-[min(80vh,600px)] w-[min(34rem,calc(100vw-2rem))] overflow-y-auto p-0"
      >
        <div className="border-b px-4 py-3">
          <div className="text-sm font-medium">Writing in a page</div>
          <div className="mt-0.5 text-xs text-muted-foreground">
            Hover a line for + and the drag handle.
          </div>
        </div>
        <div className="grid gap-x-6 gap-y-3 px-4 py-3 sm:grid-cols-2">
          {[
            [groups[0]!, groups[3]!],
            [groups[1]!, groups[2]!],
          ].map((col, ci) => (
            <div key={ci} className="space-y-3">
              {col.map((g) => (
                <section key={g.title}>
                  <h4 className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                    {g.title}
                  </h4>
                  <ul className="space-y-0.5">
                    {g.rows.map(([label, keys]) => (
                      <li
                        key={label + keys.join()}
                        className="flex items-center justify-between gap-3 py-0.5 text-sm"
                      >
                        <span className="truncate">{label}</span>
                        <Keys keys={keys} />
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
