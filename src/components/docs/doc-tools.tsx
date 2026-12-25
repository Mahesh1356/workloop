"use client";

import { useEffect, useRef, useState } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { TableOfContentData } from "@tiptap/extension-table-of-contents";
import { CaseSensitive, ChevronDown, ChevronUp, Eye, ListTree, Replace, ReplaceAll, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ToolButton as Btn } from "@/components/editor/tool-button";
import { cn } from "@/lib/utils";

/** Header button: the page's headings; click one to jump to it. */
export function OutlineButton({ editor }: { editor: Editor }) {
  const [open, setOpen] = useState(false);
  const headings = useEditorState({
    editor,
    selector: ({ editor: e }) => (e.storage.tableOfContents?.content ?? []) as TableOfContentData,
    equalityFn: (a, b) => !!b && a.length === b.length && a.every((h, i) => h.id === b[i]?.id && h.textContent === b[i]?.textContent && h.isActive === b[i]?.isActive && h.level === b[i]?.level),
  });
  const jump = (id: string, pos: number) => {
    setOpen(false);
    const el = editor.view.dom.querySelector(`[data-toc-id="${CSS.escape(id)}"]`);
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (editor.isEditable) editor.chain().setTextSelection(pos + 1).focus(undefined, { scrollIntoView: false }).run();
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label="Outline"><ListTree /></Button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent>Outline</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" className="w-72 p-1">
        <div className="px-2 pt-1 pb-1.5 text-xs font-medium text-muted-foreground">Outline</div>
        {headings.length === 0 ? (
          <p className="px-2 pb-2 text-sm text-muted-foreground">Headings you add show here.</p>
        ) : (
          <nav aria-label="Page outline" className="max-h-80 overflow-y-auto">
            {headings.map((h) => (
              <button
                key={h.id}
                type="button"
                onClick={() => jump(h.id, h.pos)}
                style={{ paddingLeft: `${(h.level - 1) * 12 + 8}px` }}
                className={cn("block w-full truncate rounded-md py-1 pr-2 text-left text-sm hover:bg-accent", h.isActive ? "font-medium text-foreground" : "text-muted-foreground")}
              >
                {h.textContent || "Untitled heading"}
              </button>
            ))}
          </nav>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Find (and, for editors, replace) in the page. Ctrl/⌘ F opens it; Esc closes it. */
export function FindBar({ editor, editable, onClose }: { editor: Editor; editable: boolean; onClose: () => void }) {
  const [term, setTerm] = useState(() => {
    const { from, to } = editor.state.selection;
    const picked = editor.state.doc.textBetween(from, to, " ");
    return picked.length <= 80 ? picked : "";
  });
  const [replaceWith, setReplaceWith] = useState("");
  const [showReplace, setShowReplace] = useState(false);
  const findInput = useRef<HTMLInputElement>(null);

  const r = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      count: e.storage.findAndReplace?.results.length ?? 0,
      index: e.storage.findAndReplace?.currentIndex ?? null,
      caseSensitive: e.storage.findAndReplace?.caseSensitive ?? false,
    }),
  });

  useEffect(() => {
    editor.commands.setSearchTerm(term);
  }, [editor, term]);
  useEffect(() => {
    editor.commands.setReplaceTerm(replaceWith);
  }, [editor, replaceWith]);
  useEffect(() => {
    findInput.current?.select();
    return () => {
      editor.commands.clearSearch();
    };
  }, [editor]);

  const close = () => {
    onClose();
    editor.commands.focus(undefined, { scrollIntoView: false });
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  return (
    <div role="search" aria-label="Find in page" className="flex h-8 min-w-0 max-w-2xl flex-1 items-center gap-0.5 rounded-md border bg-background pr-0.5 pl-2" onKeyDown={keys}>
      <div className="flex min-w-0 flex-1 items-center gap-1">
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <input
          ref={findInput}
          autoFocus
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.shiftKey) editor.commands.goToPreviousResult();
              else editor.commands.goToNextResult();
            }
          }}
          placeholder="Find in page"
          aria-label="Find in page"
          className="h-7 min-w-0 flex-1 rounded-md bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground"
        />
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {term ? (r.count ? `${(r.index ?? 0) + 1} of ${r.count}` : "No results") : ""}
        </span>
      </div>
      <Btn label="Match case" active={r.caseSensitive} onClick={() => editor.commands.setCaseSensitive(!r.caseSensitive)}><CaseSensitive /></Btn>
      <Btn label="Previous (Shift Enter)" disabled={!r.count} onClick={() => editor.commands.goToPreviousResult()}><ChevronUp /></Btn>
      <Btn label="Next (Enter)" disabled={!r.count} onClick={() => editor.commands.goToNextResult()}><ChevronDown /></Btn>
      {editable ? <Btn label="Replace" active={showReplace} onClick={() => setShowReplace((v) => !v)}><Replace /></Btn> : null}
      <Btn label="Close (Esc)" onClick={close}><X /></Btn>
      {editable && showReplace ? (
        <div className="flex min-w-0 items-center gap-0.5 border-l pl-1.5">
          <input
            value={replaceWith}
            onChange={(e) => setReplaceWith(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                editor.commands.replace();
              }
            }}
            placeholder="Replace with"
            aria-label="Replace with"
            className="h-7 w-24 min-w-0 rounded-md bg-transparent px-1 text-sm outline-none placeholder:text-muted-foreground md:w-40"
          />
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2" disabled={!r.count} onClick={() => editor.commands.replace()}>
            <Replace className="size-3.5" /> <span className="max-sm:sr-only">Replace</span>
          </Button>
          <Button variant="ghost" size="sm" className="h-7 gap-1 px-2" disabled={!r.count} onClick={() => editor.commands.replaceAll()}>
            <ReplaceAll className="size-3.5" /> <span className="max-sm:sr-only">All</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export type ViewPrefs = { focus: boolean; hidden: boolean };

/** Header menu: focus mode, hidden characters and the word count. */
export function ViewMenu({ editor, prefs, onChange }: { editor: Editor; prefs: ViewPrefs; onChange: (p: ViewPrefs) => void }) {
  const count = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      words: e.storage.characterCount?.words() ?? 0,
      characters: e.storage.characterCount?.characters() ?? 0,
    }),
  });
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label="View options"><Eye /></Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>View</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-medium text-muted-foreground">View</DropdownMenuLabel>
        <DropdownMenuCheckboxItem checked={prefs.focus} onCheckedChange={(v) => onChange({ ...prefs, focus: !!v })}>
          Focus mode
        </DropdownMenuCheckboxItem>
        <DropdownMenuCheckboxItem checked={prefs.hidden} onCheckedChange={(v) => onChange({ ...prefs, hidden: !!v })}>
          Show spaces and line breaks
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <div className="px-2 py-1.5 text-xs text-muted-foreground tabular-nums" aria-live="polite">
          {count.words.toLocaleString()} {count.words === 1 ? "word" : "words"} · {count.characters.toLocaleString()} characters
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
