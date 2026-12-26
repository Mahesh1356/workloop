"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { CircleHelp, Maximize2, Minimize2, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { checkWql } from "@/lib/shared/wql/check";
import { WqlError } from "@/lib/shared/wql/parse";
import { highlight, suggest, type PieceKind, type Suggestion, type ValueSource } from "@/lib/shared/wql/suggest";
import { WEBSITE_DOCS_URL } from "@/lib/shared/config";

export type WqlProblem = { message: string; start: number; end: number };

/** Code-editor colours, mixed toward the text colour so they read well in light and dark mode. */
export const PIECE_CLASS: Record<PieceKind, string> = {
  field: "font-medium text-[color-mix(in_oklab,var(--tone-blue)_78%,var(--foreground))]",
  keyword: "font-semibold text-[color-mix(in_oklab,var(--tone-violet)_78%,var(--foreground))]",
  op: "font-medium text-muted-foreground",
  value: "font-medium text-[color-mix(in_oklab,var(--tone-green)_78%,var(--foreground))]",
  func: "font-medium text-[color-mix(in_oklab,var(--tone-orange)_78%,var(--foreground))]",
  punct: "text-muted-foreground",
  space: "",
};
const KIND_LABEL: Record<Suggestion["kind"], string> = { field: "Field", op: "Operator", value: "Value", func: "Function", keyword: "Keyword" };

/** Same box for the text and its colours, so they line up letter by letter. */
const BOX = "px-3 py-[3px] font-mono text-[13px] leading-6 tracking-normal";

const EXAMPLES: { q: string; hint: string }[] = [
  { q: "assignee = me() AND statusCategory != Done", hint: "My open tickets" },
  { q: "created >= -8w ORDER BY created DESC", hint: "Made in the last 8 weeks, newest first" },
  { q: 'status = "In review" AND priority >= High', hint: "Important tickets waiting for review" },
  { q: "due < now() AND statusCategory != Done", hint: "Overdue" },
  { q: 'text ~ "login" OR comment ~ "login"', hint: "Words in the title, description or comments" },
  { q: "labels in (bug, crash) AND sprint in openSprints()", hint: "Bugs in running sprints" },
  { q: 'kind = doc AND text ~ "release"', hint: "Docs that mention release" },
];

/**
 * WL-31: the WQL query bar, like Jira's JQL box: one line of monospace text with colours,
 * suggestions while typing, a wavy red line under a mistake, and expand / help / search buttons.
 * Enter (or the search button) runs the query.
 */
export function WqlInput({
  value,
  onRun,
  values,
  customFields,
  problem,
  placeholder = "Search with WQL, like: assignee = me() AND statusCategory != Done",
  autoFocus,
  className,
}: {
  value: string;
  onRun: (q: string) => void;
  values?: ValueSource;
  customFields?: string[];
  /** A mistake the server found in the query that ran. */
  problem?: WqlProblem | null;
  placeholder?: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const [draft, setDraft] = useState(value);
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setDraft(value);
  }
  const [expanded, setExpanded] = useState(false);
  const [caret, setCaret] = useState<number | null>(null);
  const [active, setActive] = useState(0);
  const [closed, setClosed] = useState(true);
  const [local, setLocal] = useState<WqlProblem | null>(null);
  const [scrollX, setScrollX] = useState(0);
  const ta = useRef<HTMLTextAreaElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const listId = "wql-suggestions";

  // Check the query while typing (a short pause first), so mistakes show before running.
  useEffect(() => {
    const t = setTimeout(() => {
      if (!draft.trim()) return setLocal(null);
      try {
        checkWql(draft);
        setLocal(null);
      } catch (e) {
        if (e instanceof WqlError) setLocal({ message: e.message, start: e.pos.start, end: e.pos.end });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [draft]);
  const found = local ?? (problem && draft === value ? problem : null);

  const sugg = useMemo(() => (caret === null || closed ? null : suggest(draft, caret, values, customFields)), [draft, caret, closed, values, customFields]);
  const items = sugg?.items ?? [];
  const open = items.length > 0;
  const activeIdx = Math.min(active, Math.max(0, items.length - 1));
  // While picking from the list the query is half-written: show the mistake once the list closes.
  const shown = open && found?.start === local?.start ? null : found;

  const pieces = useMemo(() => highlight(draft), [draft]);

  const syncScroll = () => {
    if (ta.current && layer.current) layer.current.style.transform = `translate(${-ta.current.scrollLeft}px, ${-ta.current.scrollTop}px)`;
    setScrollX(ta.current?.scrollLeft ?? 0);
  };
  const readCaret = () => {
    const el = ta.current;
    if (el) setCaret(el.selectionStart === el.selectionEnd ? el.selectionStart : null);
  };

  const accept = (s: Suggestion) => {
    if (!sugg) return;
    const tail = draft.slice(sugg.to);
    const space = s.insert.endsWith("(") || /^\s/.test(tail) ? "" : " ";
    const next = draft.slice(0, sugg.from) + s.insert + space + tail;
    const at = sugg.from + s.insert.length + space.length;
    setDraft(next);
    setActive(0);
    setCaret(at);
    requestAnimationFrame(() => {
      const el = ta.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(at, at);
      setCaret(at);
      syncScroll();
    });
  };

  const run = () => {
    setClosed(true);
    onRun(draft.replace(/\s+/g, " ").trim());
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (open && e.key === "ArrowDown") { e.preventDefault(); setActive((activeIdx + 1) % items.length); return; }
    if (open && e.key === "ArrowUp") { e.preventDefault(); setActive((activeIdx - 1 + items.length) % items.length); return; }
    if (open && (e.key === "Tab" || (e.key === "Enter" && !e.metaKey && !e.ctrlKey))) { e.preventDefault(); accept(items[activeIdx]); return; }
    if (e.key === "Escape" && open) { e.preventDefault(); setClosed(true); return; }
    if (e.key === " " && e.ctrlKey) { e.preventDefault(); setClosed(false); readCaret(); return; }
    if (e.key === "Enter") { e.preventDefault(); run(); }
  };

  // Where the list opens: under the word being completed (monospace: one "ch" per letter).
  const line = sugg ? draft.slice(0, sugg.from).split("\n") : [""];
  const col = expanded ? 0 : (line[line.length - 1]?.length ?? 0);

  return (
    <div className={cn("relative min-w-0 flex-1", className)}>
      <div
        className={cn(
          "flex items-start rounded-md border bg-background shadow-xs transition-[color,box-shadow]",
          "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
          shown && "border-destructive",
        )}
      >
        <div className="relative min-w-0 flex-1 overflow-hidden">
          <div ref={layer} aria-hidden className={cn(BOX, "pointer-events-none absolute inset-0", expanded ? "whitespace-pre-wrap break-words" : "whitespace-pre")}>
            {pieces.map((p, i) => (
              <Colored key={i} text={p.text} start={p.start} cls={PIECE_CLASS[p.kind]} problem={shown} />
            ))}
            {shown && shown.start >= draft.length ? <span className="underline decoration-destructive decoration-wavy">{"\u00a0"}</span> : null}
          </div>
          <textarea
            ref={ta}
            value={draft}
            rows={expanded ? 5 : 1}
            wrap={expanded ? "soft" : "off"}
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            autoFocus={autoFocus}
            placeholder={placeholder}
            aria-label="WQL query"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open ? `${listId}-${activeIdx}` : undefined}
            aria-invalid={!!shown}
            aria-describedby={shown ? "wql-problem" : undefined}
            data-testid="wql-input"
            onChange={(e) => {
              setDraft(expanded ? e.target.value : e.target.value.replace(/\n/g, " "));
              setClosed(false);
              setActive(0);
              setCaret(e.target.selectionStart);
            }}
            onKeyDown={onKeyDown}
            onKeyUp={(e) => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) readCaret(); }}
            onClick={() => { setClosed(false); readCaret(); }}
            onFocus={() => { setClosed(false); readCaret(); }}
            onBlur={() => setTimeout(() => setClosed(true), 120)}
            onScroll={syncScroll}
            className={cn(
              BOX,
              "relative block w-full resize-none bg-transparent text-transparent caret-foreground outline-none placeholder:text-muted-foreground selection:bg-primary/25",
              expanded ? "overflow-y-auto" : "overflow-hidden whitespace-pre",
            )}
          />
        </div>
        <div className="flex h-[30px] shrink-0 items-center gap-0.5 pr-1">
          <IconBtn label={expanded ? "Make the box smaller" : "Make the box bigger"} onClick={() => setExpanded((x) => !x)}>
            {expanded ? <Minimize2 /> : <Maximize2 />}
          </IconBtn>
          <Popover>
            <PopoverTrigger asChild>
              <IconBtn label="WQL help">
                <CircleHelp />
              </IconBtn>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[26rem] p-0">
              <WqlHelp onPick={(q) => { setDraft(q); onRun(q); }} />
            </PopoverContent>
          </Popover>
          <button
            type="button"
            aria-label="Search"
            title="Search (Enter)"
            onClick={run}
            data-testid="wql-run"
            className={cn(
              "flex size-7 items-center justify-center rounded-md transition-colors [&_svg]:size-4",
              draft.trim() !== value.trim() ? "bg-primary text-primary-foreground hover:bg-primary/90" : "text-muted-foreground hover:bg-accent hover:text-foreground",
            )}
          >
            <Search />
          </button>
        </div>
      </div>

      {shown ? (
        <p id="wql-problem" role="alert" className="mt-1 text-xs text-destructive" data-testid="wql-problem">
          {shown.message}
        </p>
      ) : null}

      {open ? (
        // Positioned in the query's monospace font, so "ch" is one letter of the query.
        <div className="absolute top-full z-50 mt-1 font-mono text-[13px]" style={{ left: `max(0px, min(calc(${col}ch + 0.75rem - ${scrollX}px), calc(100% - 20rem)))` }}>
        <ul
          id={listId}
          role="listbox"
          aria-label="Suggestions"
          data-testid="wql-suggestions"
          className="max-h-72 w-80 overflow-y-auto rounded-md border bg-popover p-1 font-sans text-sm text-popover-foreground shadow-md"
        >
          {items.map((s, i) => (
            <li
              key={`${s.kind}:${s.insert}`}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === activeIdx}
              onMouseDown={(e) => { e.preventDefault(); accept(s); }}
              onMouseEnter={() => setActive(i)}
              className={cn("flex cursor-pointer items-center gap-2 rounded-sm px-2 py-1.5", i === activeIdx && "bg-accent text-accent-foreground")}
            >
              <span className={cn("max-w-[65%] shrink-0 truncate font-mono text-[13px]", s.kind === "field" && "font-medium text-foreground", s.kind === "func" && "italic text-foreground", s.kind === "keyword" && "font-semibold text-muted-foreground")}>{s.label}</span>
              <span className="ml-auto min-w-0 truncate pl-2 text-xs text-muted-foreground">{s.hint ?? KIND_LABEL[s.kind]}</span>
            </li>
          ))}
        </ul>
        </div>
      ) : null}
    </div>
  );
}

/** One coloured piece, with the mistake's part underlined in red. */
function Colored({ text, start, cls, problem }: { text: string; start: number; cls: string; problem: WqlProblem | null }) {
  const end = start + text.length;
  if (!problem || problem.end <= start || problem.start >= end) return <span className={cls}>{text}</span>;
  const a = Math.max(0, problem.start - start);
  const b = Math.min(text.length, problem.end - start);
  return (
    <span className={cls}>
      {text.slice(0, a)}
      <span className="underline decoration-destructive decoration-wavy underline-offset-4">{text.slice(a, b)}</span>
      {text.slice(b)}
    </span>
  );
}

function IconBtn({ label, children, ...rest }: { label: string; children: React.ReactNode } & React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground [&_svg]:size-4"
      {...rest}
    >
      {children}
    </button>
  );
}

/** The help card: how WQL reads, and examples you can click to run. */
export function WqlHelp({ onPick }: { onPick?: (q: string) => void }) {
  return (
    <div className="text-sm">
      <div className="border-b px-4 py-3">
        <p className="font-medium">WQL: Workloop Query Language</p>
        <p className="mt-1 text-xs text-muted-foreground">
          <span className="font-mono font-medium text-foreground">field</span> <span className="font-mono">operator</span> <span className="font-mono">value</span>, joined with{" "}
          <span className="font-mono font-semibold">AND</span> / <span className="font-mono font-semibold">OR</span>, brackets and{" "}
          <span className="font-mono font-semibold">ORDER BY</span>. Put values with spaces in quotes. Ctrl + Space shows suggestions.
        </p>
      </div>
      <ul className="max-h-72 overflow-y-auto p-1">
        {EXAMPLES.map((e) => (
          <li key={e.q}>
            <button type="button" onClick={() => onPick?.(e.q)} className="w-full rounded-sm px-3 py-1.5 text-left hover:bg-accent">
              <span className="block font-mono text-xs">
                {highlight(e.q).map((p, i) => (
                  <span key={i} className={PIECE_CLASS[p.kind]}>{p.text}</span>
                ))}
              </span>
              <span className="block text-xs text-muted-foreground">{e.hint}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="border-t px-4 py-2 text-xs">
        <a href={`${WEBSITE_DOCS_URL}/wql`} target="_blank" rel="noreferrer" className="text-primary hover:underline">
          All fields, operators and functions
        </a>
      </div>
    </div>
  );
}
