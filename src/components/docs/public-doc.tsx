"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useParams } from "next/navigation";
import { format } from "date-fns";
import { FileX } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { WorkloopMark } from "@/components/brand/workloop-mark";
import { DOC_CLASS } from "./doc-styles";
import { MarkdownContent, MarkdownPreview } from "./markdown-preview";
import { markdownFileUrl } from "@/lib/shared/markdown-file";

type PublicPage = { title: string; icon: string | null; html: string; updated_at: string };

/**
 * Twitch only plays inside sites named in its address (`parent=`). The server
 * can't know this site's name, so name it here.
 */
function twitchHere(html: string) {
  const host = encodeURIComponent(window.location.hostname);
  return html.replace(/(https:\/\/(?:player|clips)\.twitch\.tv\/[^"]*?[?&;]parent=)localhost/g, `$1${host}`);
}

/** Clean reading layout for a public link. The HTML is sanitized on the server (allowlist). */
export function PublicDoc() {
  const { token } = useParams<{ token: string }>();
  const [page, setPage] = useState<PublicPage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetch(`/api/v1/public/docs/${encodeURIComponent(token)}`, { credentials: "omit", cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!alive) return;
        if (!r.ok) setError(r.status === 429 ? "Too many visits from your network. Please wait a minute and reload." : (j?.error?.message ?? "This link doesn't work."));
        else setPage({ ...(j as PublicPage), html: twitchHere((j as PublicPage).html) });
      })
      .catch(() => alive && setError("You're offline, or the server can't be reached."));
    return () => {
      alive = false;
    };
  }, [token]);

  useEffect(() => {
    if (page) document.title = `${page.title} · Workloop`;
  }, [page]);

  return (
    <div className="flex min-h-svh flex-col bg-background">
      <main className="mx-auto w-full max-w-3xl flex-1 px-5 pt-12 pb-20 md:px-8 md:pt-20">
        {error ? (
          <div className="flex flex-col items-center gap-3 py-24 text-center">
            <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground"><FileX className="size-5" /></span>
            <h1 className="text-lg font-semibold">This page isn&apos;t available</h1>
            <p className="max-w-sm text-sm text-muted-foreground">{error}</p>
          </div>
        ) : !page ? (
          <div className="space-y-4">
            <Skeleton className="h-10 w-2/3" />
            <Skeleton className="h-4 w-40" />
            <div className="space-y-2.5 pt-6">{[95, 90, 70, 85, 60].map((w, i) => <Skeleton key={i} className="h-4" style={{ width: `${w}%` }} />)}</div>
          </div>
        ) : (
          <article>
            {page.icon ? <div className="mb-4 text-5xl leading-none">{page.icon}</div> : null}
            <h1 className="text-3xl font-bold tracking-tight md:text-[2.5rem] md:leading-tight">{page.title}</h1>
            <p className="mt-2 text-xs text-muted-foreground">Updated {format(new Date(page.updated_at), "PP")}</p>
            <PublicDocBody key={token} html={page.html} token={token} />
          </article>
        )}
      </main>
      <footer className="border-t py-5">
        <div className="mx-auto flex max-w-3xl items-center justify-center gap-2 px-5 text-xs text-muted-foreground">
          <span className="inline-flex size-4 items-center justify-center rounded bg-[#0c0c0e] text-white"><WorkloopMark className="size-3" /></span>
          Made with Workloop
        </div>
      </footer>
    </div>
  );
}

function PublicDocBody({ html, token }: { html: string; token: string }) {
  const [previews, setPreviews] = useState<{ element: HTMLElement; preview: React.ReactNode }[]>([]);
  const attachPreviews = useCallback((body: HTMLDivElement | null) => {
    if (!body) return;
    const blocks = body.querySelectorAll<HTMLElement>('[data-type="markdownFile"] [data-markdown-preview]');
    setPreviews(Array.from(blocks).flatMap((element) => {
      const block = element.closest('[data-type="markdownFile"]');
      const source = element.getAttribute("data-markdown-source");
      if (source !== null) return [{ element, preview: <MarkdownContent source={source} /> }];
      const id = block?.getAttribute("data-markdown-file-id");
      const url = markdownFileUrl(id, token);
      return url ? [{ element, preview: <MarkdownPreview url={`${url}?preview=markdown`} /> }] : [];
    }));
  }, [token]);
  return (
    <>
      <div ref={attachPreviews} className={cn(DOC_CLASS, "mt-8 [&_input]:pointer-events-none")} dangerouslySetInnerHTML={{ __html: html }} />
      {previews.map(({ element, preview }, index) => createPortal(preview, element, index))}
    </>
  );
}
