# Security decisions

Conscious trade-offs from the 28 Dec 2026 security audit (epic WL-61).
Each entry: what we accept, why, what contains it, and when to revisit.

## CSP allows inline scripts (WL-67) — accepted

`script-src` includes `'unsafe-inline'` (see `next.config.ts`).

Why: the signed-in app is a static shell rendered in the browser, with
Next.js cache components. Nonce-based CSP requires a fresh nonce per
request, which forces every page to render per request and loses the
static shell. Hash-based CSP does not work either: Next's inline bootstrap
scripts change between builds and routes.

Containment: the rest of the header set is strict (`default-src 'self'`,
`frame-ancestors 'none'`, `object-src 'none'`, HSTS preload, nosniff,
COOP). User content is sanitized before rendering (public docs go through
`src/lib/server/sanitize.ts`, covered by unit tests), and chart styles are
hex-validated. No known XSS sink exists today; this is an impact amplifier
if one is introduced, not a current vulnerability.

Revisit when: the app moves to per-request rendering for another reason,
or Next.js supports nonces with cache components. Until then, any new
`dangerouslySetInnerHTML` needs sanitizer tests in the same change.

## Public version and workspace name (WL-71) — accepted

`GET /api/health` returns the exact version, and
`GET /api/v1/public/server` returns version, minimum app version,
workspace name and logo hash, all without sign-in.

Why: the phone app must check server compatibility and show which
workspace you are about to join before sign-in; self-hosters check
`/api/health` after a manual update (docs/manual-update.md). Removing the
version from one endpoint while the other must keep it would not reduce
fingerprinting.

Containment: nothing else is disclosed — no user data, no counts, no
configuration. Both endpoints are rate limited. Knowing the version only
helps an attacker after a CVE is public, by which time updating is the
fix either way.

Revisit when: a hosted multi-workspace offering exists, where workspace
names of other tenants would leak. That is the WL-75 redesign gate.

## CSRF origin check and x-forwarded-host (WL-71) — follow-up open

The write-origin check in `src/lib/api/route.ts` compares the `Origin`
host against `x-forwarded-host` when present. Practical risk is low (a
browser cannot set that header cross-site without a preflight, and
SameSite=Lax cookies back it up), but the check should not trust an
arbitrary forwarded host: validate it against the configured site URL
(`APP_URL`) and fall back to `host`. This was not changed in the WL-61
batch-2 branch because `route.ts` was already modified by the in-review
PR for WL-62/63/65/70; do it as the first change after that PR merges.

## Dependency audit exceptions (WL-68)

CI fails on high/critical vulnerabilities in production packages
(`npm audit --audit-level=high --omit=dev`, blocking). If a finding has
no fix yet, record it here — advisory, affected package, why it does not
apply or the mitigation, and a review date — instead of silencing CI.

No exceptions recorded yet. Note: the audit could not be run from the
audit environment or the maintainer VM (registry returns 403 there), so
the first CI run after this change is the first real triage.

## Personal access tokens and MFA (WL-66) — accepted, documented

A PAT satisfies the workspace MFA policy if its owner has a verified
factor, even though the token itself is a single factor. This is standard
for PATs (GitHub behaves the same), and the containment is lifecycle:
tokens always expire within 365 days, default to read-only scopes, and
are revoked automatically on password change. Admins can turn the AI
connection off per user or workspace-wide.
