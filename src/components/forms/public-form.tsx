"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CircleCheck, ClipboardX, Eye, LockKeyhole, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ButtonSpinner } from "@/components/common/pending-button";
import { WorkspaceLogo } from "@/components/brand/workloop-mark";
import { HONEYPOT, checkAnswers, formFields, type FormField } from "@/lib/shared/forms";
import { FieldInput, type FillValues } from "./fill-fields";

type FillForm = { title: string; description: string; fields: FormField[]; access: "workspace" | "project" | "public"; accepting: boolean };
type Brand = { name: string | null; logo: string | null };
type Done = { thank_you: string; number?: number; ticket?: { key: string } };

/** The page behind a form's link (/f/<slug>): questions, then a thank-you page. */
export function PublicForm() {
  const { slug } = useParams<{ slug: string }>();
  const [form, setForm] = useState<FillForm | null>(null);
  const [problem, setProblem] = useState<{ kind: "missing" | "sign_in" | "closed" | "error"; text: string } | null>(null);
  const [brand, setBrand] = useState<Brand | null>(null);
  const [values, setValues] = useState<FillValues>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [trap, setTrap] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  // The form's manager is looking at the unpublished version: they can try it, but not send it.
  const [preview, setPreview] = useState<{ published: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    const wantPreview = new URLSearchParams(window.location.search).get("preview") === "1";
    fetch(`/api/v1/public/forms/${encodeURIComponent(slug)}${wantPreview ? "?preview=1" : ""}`, { credentials: "same-origin", cache: "no-store" })
      .then(async (r) => {
        const j = await r.json().catch(() => null);
        if (!alive) return;
        if (r.ok) {
          const f = j.form as FillForm;
          setForm(f);
          if (j.preview) setPreview({ published: !!j.published });
          else if (!f.accepting) setProblem({ kind: "closed", text: "This form isn't taking responses right now." });
        } else if (r.status === 401) setProblem({ kind: "sign_in", text: "Sign in with your work account to fill this form." });
        else if (r.status === 429) setProblem({ kind: "error", text: "Too many visits from your network. Please wait a minute and reload." });
        else setProblem({ kind: "missing", text: j?.error?.message ?? "This form doesn't exist or was turned off." });
      })
      .catch(() => alive && setProblem({ kind: "error", text: "You're offline, or the server can't be reached." }));
    fetch("/api/v1/public/brand").then((r) => (r.ok ? r.json() : null)).then((b) => alive && setBrand(b)).catch(() => {});
    return () => {
      alive = false;
    };
  }, [slug]);

  useEffect(() => {
    if (form) document.title = `${form.title} · ${brand?.name ?? "Workloop"}`;
  }, [form, brand]);

  const submit = async () => {
    if (!form) return;
    const fields = formFields.parse(form.fields);
    const raw: Record<string, unknown> = {};
    for (const f of fields) raw[f.id] = f.type === "file" ? ((values[f.id] as File[] | undefined)?.length ? values[f.id] : null) : values[f.id];
    const check = checkAnswers(fields, raw);
    if (!check.ok) {
      setErrors(check.errors);
      document.querySelector(`[data-testid="question-${Object.keys(check.errors)[0]}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setErrors({});
    setSendError(null);
    setSending(true);
    try {
      const files = fields.filter((f) => f.type === "file" && (values[f.id] as File[] | undefined)?.length);
      const answers = { ...check.answers };
      for (const f of files) delete answers[f.id];
      let res: Response;
      if (files.length) {
        const fd = new FormData();
        fd.set("answers", JSON.stringify(answers));
        fd.set(HONEYPOT, trap);
        for (const f of files) for (const file of values[f.id] as File[]) fd.append(`file:${f.id}`, file);
        res = await fetch(`/api/v1/public/forms/${encodeURIComponent(slug)}/submit`, { method: "POST", body: fd, credentials: "same-origin" });
      } else {
        res = await fetch(`/api/v1/public/forms/${encodeURIComponent(slug)}/submit`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers, [HONEYPOT]: trap }),
          credentials: "same-origin",
        });
      }
      const j = await res.json().catch(() => null);
      if (res.ok) {
        setDone(j as Done);
        window.scrollTo({ top: 0 });
      } else if (res.status === 400 && j?.error?.details && typeof j.error.details === "object") {
        setErrors(j.error.details as Record<string, string>);
        setSendError(j.error.message ?? "Some answers need another look.");
      } else if (res.status === 429) setSendError("You've sent a lot of responses in a short time. Please wait a few minutes and try again.");
      else setSendError(j?.error?.message ?? "Couldn't send your response. Please try again.");
    } catch {
      setSendError("You're offline. Your answers are still here; try again when you're connected.");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-svh flex-col bg-muted/30">
      <header className="flex items-center gap-2.5 px-5 py-4 md:px-8">
        <WorkspaceLogo src={brand?.logo ? `/api/v1/public/brand/logo?v=${brand.logo}` : null} size="sm" />
        <span className="truncate text-sm font-medium">{brand?.name ?? ""}</span>
      </header>
      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pt-4 pb-20 md:px-6 md:pt-8">
        {done ? (
          <div className="rounded-2xl border bg-card px-6 py-12 text-center shadow-(--card-shadow)" data-testid="form-thank-you">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary text-primary-foreground"><CircleCheck className="size-6" /></span>
            <h1 className="mt-4 text-xl font-semibold tracking-tight">{form?.title}</h1>
            <p className="mx-auto mt-2 max-w-md text-[15px] whitespace-pre-line text-muted-foreground">{done.thank_you}</p>
            {done.ticket ? <p className="mt-3 text-sm text-muted-foreground">Your request is ticket <span className="font-mono font-medium text-foreground">{done.ticket.key}</span>.</p> : null}
            <Button variant="outline" className="mt-6" onClick={() => { setDone(null); setValues({}); }}>Send another response</Button>
          </div>
        ) : problem && problem.kind !== "closed" ? (
          <Problem kind={problem.kind} text={problem.text} slug={slug} />
        ) : !form ? (
          <div className="space-y-3">
            <Skeleton className="h-28 rounded-2xl" />
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
          </div>
        ) : (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
            className="space-y-3"
          >
            <div className="rounded-2xl border border-t-4 border-t-foreground bg-card p-5 shadow-(--card-shadow) md:p-6">
              <h1 className="text-2xl font-semibold tracking-tight">{form.title}</h1>
              {form.description ? <p className="mt-2 text-[15px] whitespace-pre-line text-muted-foreground">{form.description}</p> : null}
              {form.fields.some((f) => f.required) ? <p className="mt-3 text-xs text-muted-foreground"><span className="text-destructive">*</span> Required</p> : null}
            </div>
            {preview ? (
              <div className="tint flex items-start gap-2.5 rounded-xl border p-4 text-sm [--tint:var(--tone-blue)]" data-testid="form-preview">
                <Eye className="mt-0.5 size-4 shrink-0" />
                <span>
                  <span className="font-medium">Preview.</span>{" "}
                  {preview.published ? "This shows your unpublished changes. People filling the form still see the published version until you press Publish changes." : "This form isn't published yet, so nobody else can open this link. Press Publish when it's ready."}{" "}
                  Sending is turned off here.
                </span>
              </div>
            ) : null}
            {problem?.kind === "closed" ? <div className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">{problem.text}</div> : null}
            {form.fields.map((f) => (
              <FieldInput key={f.id} field={f} value={values[f.id]} onChange={(v) => setValues((s) => ({ ...s, [f.id]: v }))} error={errors[f.id]} disabled={sending || (!form.accepting && !preview)} />
            ))}
            {/* Spam trap: hidden from people and screen readers; bots fill it. */}
            <div aria-hidden className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden">
              <label>
                Website
                <input tabIndex={-1} autoComplete="off" name={HONEYPOT} value={trap} onChange={(e) => setTrap(e.target.value)} />
              </label>
            </div>
            {sendError ? <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" role="alert">{sendError}</p> : null}
            <div className="flex items-center justify-between gap-3 pt-2">
              <Button type="submit" disabled={sending || !form.accepting} className="min-w-28">
                {sending ? <ButtonSpinner /> : <Send />} Send
              </Button>
              <button type="button" className="text-sm text-muted-foreground hover:text-foreground" onClick={() => { setValues({}); setErrors({}); }}>
                Clear form
              </button>
            </div>
          </form>
        )}
      </main>
      <footer className="py-5 text-center text-xs text-muted-foreground">Made with Workloop · Never share passwords in a form</footer>
    </div>
  );
}

function Problem({ kind, text, slug }: { kind: "missing" | "sign_in" | "error"; text: string; slug: string }) {
  const Icon = kind === "sign_in" ? LockKeyhole : ClipboardX;
  return (
    <div className="flex flex-col items-center gap-3 rounded-2xl border bg-card px-6 py-16 text-center shadow-(--card-shadow)">
      <span className="flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground"><Icon className="size-5" /></span>
      <h1 className="text-lg font-semibold">{kind === "sign_in" ? "Sign in to fill this form" : "This form isn't available"}</h1>
      <p className="max-w-sm text-sm text-muted-foreground">{text}</p>
      {kind === "sign_in" ? (
        <Button asChild className="mt-2">
          <Link href={`/sign-in?next=${encodeURIComponent(`/f/${slug}`)}`}>Sign in</Link>
        </Button>
      ) : null}
    </div>
  );
}
