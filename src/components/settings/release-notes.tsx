"use client";

import { Fragment } from "react";

/** Render GitHub release notes (a small, safe Markdown subset) without HTML injection. */
export function ReleaseNotes({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r/g, "").split("\n");
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  const flush = () => {
    if (list.length) {
      out.push(
        <ul key={`l${out.length}`} className="my-1.5 list-disc space-y-0.5 pl-5">
          {list.map((l, i) => <li key={i}>{inline(l)}</li>)}
        </ul>,
      );
      list = [];
    }
  };
  for (const raw of lines) {
    const line = raw.trimEnd();
    const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
    if (bullet) { list.push(bullet[1]!); continue; }
    flush();
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) out.push(<p key={out.length} className="mt-3 text-sm font-semibold first:mt-0">{inline(h[2]!)}</p>);
    else if (line.trim()) out.push(<p key={out.length} className="my-1">{inline(line)}</p>);
  }
  flush();
  return <div className={className}>{out}</div>;
}

function inline(s: string): React.ReactNode {
  // **bold** and `code`; everything else is plain text.
  const parts = s.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((p, i) =>
    p.startsWith("**") && p.endsWith("**") ? <strong key={i}>{p.slice(2, -2)}</strong>
    : p.startsWith("`") && p.endsWith("`") ? <code key={i} className="rounded bg-muted px-1 py-0.5 font-mono text-[0.85em]">{p.slice(1, -1)}</code>
    : <Fragment key={i}>{p}</Fragment>,
  );
}
