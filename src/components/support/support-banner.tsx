"use client";

import { useEffect, useState } from "react";
import { Heart, X } from "lucide-react";
import { SPONSORS_URL } from "@/lib/shared/config";

const KEY = "workloop:support-banner";

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * A quiet "Support Workloop" note, shown at most once a day per person
 * (remembered in this browser). Closing it hides it until tomorrow.
 */
export function SupportBanner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) !== today()) {
        const t = setTimeout(() => {
          localStorage.setItem(KEY, today()); // counts as shown today, even if not closed
          setShow(true);
        }, 1500);
        return () => clearTimeout(t);
      }
    } catch {
      // storage blocked: never show
    }
  }, []);
  if (!show) return null;
  return (
    <div role="region" aria-label="Support Workloop" className="border-b bg-gradient-to-r from-foreground/[0.03] via-transparent to-transparent animate-in fade-in slide-in-from-top-1 duration-300">
      <div className="flex items-center gap-3 px-3 py-1.5 text-[13px] md:px-4">
        <Heart className="size-3.5 shrink-0 fill-[oklch(0.62_0.12_15)] text-[oklch(0.62_0.12_15)]" />
        <p className="min-w-0 flex-1 truncate text-muted-foreground">
          <span className="font-medium text-foreground">Workloop is free and open source.</span>
          <span className="hidden sm:inline"> If it saves your team money, consider supporting its development.</span>
        </p>
        <a
          href={SPONSORS_URL}
          target="_blank"
          rel="noreferrer"
          onClick={() => setShow(false)}
          className="shrink-0 rounded-md border bg-background px-2 py-0.5 text-xs font-medium shadow-xs transition-colors hover:bg-accent"
        >
          Sponsor
        </a>
        <button type="button" onClick={() => setShow(false)} className="-mr-1 shrink-0 rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Close for today">
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
