# Code-quality notes (WL-76 batch B, 30 Dec 2026)

## `noUncheckedIndexedAccess` — trialled, deferred (WL-89)

Trialled on `main` at cd62528 with `tsc --noEmit --noUncheckedIndexedAccess`:
**244 errors**, well over the ~80-error budget for fixing in one batch, so the
flag is **not** enabled yet. Where they are:

- `src/lib/shared/wql/parse.ts` — 111 (token-stream indexing throughout the parser)
- `src/lib/server/wql.ts` — 34
- `src/lib/shared/wql/suggest.ts` — 18, `time.ts` — 10, `fields.ts` — 4, `check.ts` — 2
- `src/components/settings/ai-connection.tsx` — 10
- the rest scattered (notify/send, chat-apps/intercom, teams/slack routes, tests, …)

Most are parser internals where the index is provably in range, so fixing them
well means giving the WQL parser a cursor type that returns `Token` (throwing at
end of input) rather than sprinkling `!`/`??` over ~180 sites. Suggested order:
WQL parser cursor first (~180 errors), then the long tail, then flip the flag.
`exactOptionalPropertyTypes` was not trialled (audit already judged it too noisy).

## Silent `.catch` audit (WL-90)

78 `.catch(` sites in `src/` at cd62528. Categories, all intentional unless noted:

- **User-visible already**: mutation/`onError` toasts, `setError` state, or a
  reply back into Slack/Teams/Intercom. The description autosave
  (`item-detail.tsx`) is in this group — it saves through `useUpdateItem`, whose
  `onError` toasts — but the message was a generic "Couldn't save"; it now says
  "Couldn't save your description edits", including when the panel has closed.
- **Logged**: server-side background work (`console.error("[slack]")`, cron,
  notify flush) where there is no user to show anything to.
- **Parse fallbacks**: `res.json().catch(() => null)` and friends; the caller
  handles the null.
- **Best-effort cleanup/teardown**: sign-out, cache clear, push unsubscribe,
  upload-cancel, PDF task destroy — failure leaves nothing inconsistent.
- **Best-effort enhancement**: brand/logo fetch, portal-only redirect check
  (`app-shell.tsx`), new-notification toast fetch (`notifications/live.tsx`),
  dashboard "remember current" write, service-worker registration (warns).
  The screen already works without these; a toast would be noise. The two
  named in the audit now carry a comment saying so.

No other site swallows a failure of something the user asked to save.
