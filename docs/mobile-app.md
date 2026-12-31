# Workloop for phones: server side

What the Workloop phone app ([Mahesh1356/workloop-mobile](https://github.com/Mahesh1356/workloop-mobile)) calls on a Workloop server, from Workloop 0.3.0. Everything else the app uses is the normal `/api/v1` API, with the same permissions as the web.

## 1. Check the server

`GET /api/v1/public/server` (no sign-in, cached for a minute):

```json
{
  "product": "workloop",
  "version": "0.3.0",
  "minAppVersion": "0.1.0",
  "workspaceName": "Acme",
  "logo": "3f2a9c1b0d4e",
  "signIn": { "password": true, "appTokens": true, "sso": [] },
  "features": { "live": true, "push": false, "docContent": true, "webEditor": true }
}
```

- `product` must be `"workloop"`. Anything else is not a Workloop server.
- If the app's version is older than `minAppVersion`, ask the person to update the app. Servers set it with `MOBILE_MIN_APP_VERSION` (default `0.1.0`).
- `logo` is a hash when a logo is set; the image is at `GET /api/v1/public/brand/logo`.
- Older servers answer 404 here. Fall back to `GET /api/health` and the cookie sign-in.

## 2. Sign in

`POST /api/v1/auth/app/sign-in`

```json
{ "email": "priya@acme.com", "password": "…", "device": { "name": "Priya's iPhone", "platform": "ios", "appVersion": "0.1.0" } }
```

`platform` is `ios`, `android` or `other`. `name` (1 to 80 characters) is what the person sees in Profile › Signed-in phones, so use the phone's own name.

Answer:

```json
{
  "tokenType": "bearer",
  "accessToken": "eyJ…",
  "refreshToken": "v1a2…",
  "expiresAt": "2027-01-05T10:00:00.000Z",
  "expiresIn": 3600,
  "mfaRequired": false,
  "factorId": null,
  "user": { "id": "…", "email": "priya@acme.com" },
  "device": { "id": "…" }
}
```

Errors: 401 `unauthorized` (wrong email or password), 403 `forbidden` (account turned off), 400 `bad_request` (bad device info), 429 `rate_limited` (5 tries per 15 minutes per IP and per email).

Keep both tokens in secure storage (Keychain or Keystore), never in the drift cache.

## 3. Two-step code

When `mfaRequired` is true, the tokens work only for the two-step routes until the code is checked. Every other call answers 401 `mfa_required`.

`POST /api/v1/auth/app/mfa/verify` with the bearer token and `{ "code": "123456" }` (add `"factorId"` from sign-in if you have it).

The answer is a **new** token pair (same shape as sign-in, without `mfaRequired`). Replace the old pair with it. Wrong code: 400. Limit: 5 tries per 5 minutes.

Setting up two-step sign-in from the app works with the existing routes: `POST /api/v1/auth/mfa` (returns an `otpauth://` `uri`), then `POST /api/v1/auth/app/mfa/verify` with the first code. Use the app route, not `/auth/mfa/verify`: only the app route hands back the new tokens.

If `GET /api/v1/me` shows `workspace.require_mfa` and `user.hasMfa` false, the person must set up two-step sign-in first.

## 4. Every call

Send `Authorization: Bearer <accessToken>` on every `/api/v1` call. No cookies, and no `Origin` header needed.

When a call answers **401**:

1. Refresh once (below) and repeat the call with the new access token.
2. If the refresh also answers 401, the phone was signed out (removed in Profile, "Sign out everywhere", password changed elsewhere, or account turned off). Clear the tokens and the drift cache, and show sign-in with "Please sign in again."

Refresh a minute before `expiresAt` too, so most calls never hit a 401. Only one refresh at a time: queue other calls behind it.

Personal access tokens (`wl_pat_…`) don't work on `/api/v1`; they are for the AI connection only.

## 5. Refresh

`POST /api/v1/auth/app/refresh` with `{ "refreshToken": "…", "appVersion": "0.1.1" }` (no bearer header needed; `appVersion` is optional and updates what Profile shows).

The answer is a new pair. **Each refresh token works once.** Save the new one before using the new access token. Using an old refresh token again after 10 seconds ends the phone's sign-in (that is how a stolen token is caught), so never retry a refresh with a token that already succeeded.

## 6. Sign out

`POST /api/v1/auth/sign-out` with the bearer token. This ends the sign-in on the server and removes the phone from Profile. Clear the tokens and the drift cache whatever it answers.

`POST /api/v1/profile/sign-out-all` signs out every browser and every phone, this one included.

## 7. Phones list

`GET /api/v1/profile/devices` → `{ devices: [{ id, device_name, platform, app_version, created_at, last_used_at, current }] }`. `current` is true for the phone making the call. `DELETE /api/v1/profile/devices/{id}` removes one. The web shows the same list in Settings › Profile.

Changing the password from the app (`POST /api/v1/profile/password`) signs out the other phones and keeps this one.

## 8. Saving page text

`POST /api/v1/docs/{id}/content`:

```json
{ "content": { "type": "doc", "content": [ … ] }, "version": 42, "title": "Trip notes" }
```

- `content` is the whole page as Tiptap JSON, in the shape `GET /api/v1/docs/{id}` answers in `doc.content`. Use only the blocks and marks the web editor has; unknown ones answer 400.
- `version` is `doc.version` from when the person started editing. `title` is optional.
- Space editors only (403 for readers).
- If someone changed the page since that version, the answer is 409 `version_conflict` with `details.current` = `{ id, title, content, version, updated_at }`. Show their version, let the person redo or merge their change, then save again with the new version.
- On success: `{ version, updated_at, merged_from_server, content }`. Keep the new `version` for the next save.

The server turns the text into a live-editing change and merges it, so people with the page open on the web see it within a second or two, and history and @mentions work as usual. It's not live editing on the phone: the app doesn't see others typing.

## 9. Editing a page with the web's editor

The app shows the web's own Docs editor in a WebView, so phones get the same editor as the web: slash menu, tables, checklists, images, @mentions and live editing with others. Use `POST /docs/{id}/content` (section 8) only as the fallback when this isn't there.

**1. Ask for a one-time link.** `POST /api/v1/auth/app/web-session` with the bearer token and

```json
{ "next": "/app/docs/<doc id>/edit?theme=dark" }
```

`next` must be exactly that shape (`theme` is `light` or `dark`, and optional). The answer:

```json
{ "url": "https://work.acme.com/auth/app/handoff?code=…", "expiresAt": "2027-01-05T10:00:00.000Z" }
```

The link works **once**, for **60 seconds**, for that one page and the same person. Ask for a new one each time the person taps Edit. Errors: 404 (no such page, or no access), 400 (bad `next`, or a cookie call), 401 `mfa_required` (finish the two-step code first). The `url` uses the same address the app called, so the WebView's cookies belong to that server.

**2. Open it in the WebView.** The link signs the WebView in as the same person and redirects to the editor page. A used or expired link lands on `/app/expired` instead and sends an `error` message (below). If the app's sign-in passed two-step sign-in, the WebView's does too. Removing the phone in Profile (or anything else that signs the phone out) also signs out its WebView.

**3. Listen to the page.** Add a JavaScript channel named `WorkloopApp`. The page calls `WorkloopApp.postMessage(JSON.stringify(message))` with:

| Message | When |
| --- | --- |
| `{ "type": "ready" }` | The editor has loaded the page |
| `{ "type": "saved", "version": 43, "title": "Offsite plan" }` | After each save (every few seconds while typing). Refresh the app's copy |
| `{ "type": "openItem", "projectKey": "WEB", "number": 12 }` | A ticket mention or ticket link was tapped. Open the ticket in the app |
| `{ "type": "openDoc", "id": "…" }` | A link to another page was tapped |
| `{ "type": "error", "message": "…" }` | The page can't be opened (signed out, no access, in the trash, or the link expired). Close the WebView and show the message |

The page doesn't navigate for `openItem` and `openDoc`. Other links on the same server open in the WebView; keep links to other sites out of it.

**4. When the person closes the editor**, just close the WebView: the editor saves when the page is hidden. Then refresh the page with `GET /docs/{id}`.

People who can only read the page get the same page, read-only. The page has the page title and the editor only, with a small bar for the save state, who else is editing and an image button.

The editor page is for the app only. Nothing on the website links to it, search engines are told to skip it, and it needs a signed-in person with access to the page, like the normal Docs page.

On a server without `/auth/app/web-session` (404), use the app's own editor and `POST /docs/{id}/content`.

## 10. Smaller things

- `GET /api/v1/me`: `user.role_name` (the person's workspace role, default or custom) and `dates` = `{ week_start, date_format, workspace_date_format, time_zone }`. `week_start` is 0 (Sunday) to 6; `date_format` is the person's own format, or the workspace's when they have none. These names stay put.
- `GET /api/v1/my-work` also takes `scope` (`assigned`, `reported`, `watching`) and `done_days` (`0`, `7`, `30`), and the answer now has `sprints` next to `items`. Without them it works as before.
- `GET /api/v1/my-work` answers an `ETag`. Send it back as `If-None-Match`; when nothing changed the answer is 304 with no body, so keep the saved list.
- Docs pages (`doc.content`) can also hold, since WL-12: text colour and highlight (`textStyle` with `color`, `highlight` with `color`), `underline`, `subscript`, `superscript`, `rubyText` (`rt`), `textAlign` on paragraphs and headings, formulas (`inlineMath` / `blockMath` with a LaTeX `latex` attribute), collapsible sections (`details` › `detailsSummary` + `detailsContent`), code blocks with a `language`, and `youtube`, `twitch` and `audio` blocks with a `src` link. The WebView editor already handles all of them. A native screen that can't draw one should show its text (a formula's LaTeX, a section's title and content, a video's link), never drop it.
- An `image`'s `alt` is the description people wrote for it (null until then). Use it as the image's accessibility label.
- Comments can be replies (WL-15): `comment.parent_id` is the top-level comment they answer, or `null`. Show replies under that comment, oldest first. `comment.reply_to_id` is the comment that was answered: when it's another reply (not the top comment), quote that reply above the text. Threads are one level deep, and a reply whose comment was deleted has a `parent_id` that isn't in the list: show it on its own. To reply, send `parent_id` with `POST /api/v1/items/{id}/comments`.
- Ticket descriptions (`item.description`) and comment bodies (`comment.body`) are Tiptap JSON with the basic blocks of Docs pages (not the page-only ones above). Since the editor change after 0.3.1 they can also hold tables (`table` › `tableRow` › `tableHeader` / `tableCell` › paragraphs) and images (`image` with `src` = `/api/v1/files/{id}` and `fileId`). Show a table as a grid, or as rows of text if the app can't draw one yet; never drop it without a trace.
- `GET /api/v1/notifications`: each row now has `changes`, a list of what changed for `kind = "watched_changed"`, in this order: `"title"`, `"description"`, `"status"`, `"deleted"`, `"restored"` (empty for other kinds and for older rows). Word it like the web: one change → "changed the title of" / "edited the description of" / "changed the status of"; several → "changed the title and status of"; "deleted" or "restored" win; empty → "updated". A grouped notice keeps its `id` and moves to the top (`created_at` changes), so update the row in place.
- **Priorities are per project now.** Each project has its own list (name, colour, icon, order) in Project settings › Priorities; a new project starts with Urgent, High, Medium, Low and No priority. `GET /api/v1/priorities` lists every priority the person can see (`id`, `project_id`, `name`, `color` as `#rrggbb`, `icon` as a lucide name such as `signal-high`, `level`, `position`), small enough to load once and keep. Tickets now have `priority_id` next to `priority`: draw the priority from `priority_id` (its name, colour and icon), and fall back to the old look of `priority` when it's missing or unknown. `priority` stays the standard level the priority counts as, so sorting and filters work as before. To change a ticket's priority send `priority_id` (one of that project's); sending only `priority` still works and picks the project's first priority on that level. `GET /api/v1/projects/{key}` also lists `priorities` in order.
- `POST /api/v1/projects/{key}/labels/copy` with `{ from: "OTHERKEY" }` copies another project's labels; names already there are skipped. The answer says how many were `copied`.
- The same works for `statuses/copy`, `types/copy`, `priorities/copy` and `fields/copy` (project admins only). Nothing is changed or removed.
- `POST /api/v1/projects/{key}/duplicate` with `{ name, key, members: true|false }` makes a new project with this one's settings, workflow, types, priorities, labels and custom fields, but no tickets. Answers `201 { project }`; `409` when the key is taken.
- **Starred and recent.** `GET /api/v1/me/shortcuts` answers `{ starred: [{ kind, id, at }], recent: [{ kind, id, at }] }`, where `kind` is `project`, `space`, `form` or `board`, newest first. Star or unstar with `PUT /api/v1/me/shortcuts` and `{ kind, id, starred: true|false }`. Tell the server someone opened one with `POST /api/v1/me/recent` and `{ kind, id }`; it keeps the latest 20 of each kind. The web lists starred first, then recently opened, then the rest, and shows 5 in the side menu. Stars and visits are per person and shared with the web, so a star set on the phone shows on the web too.
- **Combined boards (WL-26).** `GET /api/v1/boards` lists `boards` (mine and shared with me: `id`, `name`, `wql`, `project_id` = the project it sits under or null, `columns`, `swimlane`, `mine`, `owner`). `GET /api/v1/boards/{id}` gives the board, its `items` (up to 500; `total` and `truncated` say if there are more), every `statuses` row of the projects they come from (with `project_id`), and `projects`, `types`, `labels`, `people`. Columns: when `columns` is null they are To do / In progress / Done by `category`; otherwise each column lists status names (match without case). Show each card's own status. To move a card use the normal `POST /api/v1/items/{id}/move` with `status_id`: for a column, the first status (by `position`) of that ticket's own project that fits it. `wql_error` set means the saved query stopped working; show its message. `kind: "board"` works in stars and recents too.

## 11. Not built yet

- Push alerts for phones (`features.push` is false). The `app_sessions` table already has a `push_token` column for it.
- Links that open in the app (`/.well-known/apple-app-site-association` and `assetlinks.json`).
- SSO (`signIn.sso` stays empty).

## Notification emails (WL-5)

- `GET/PATCH /api/v1/notifications/prefs` now also has `email` (true/false) and `emailKinds` (per kind) in the answer; send `email` and `email_kinds` to change them. Missing means on. A settings screen in the app can show the same switches as the web's Settings → Notifications → Email.
- A new notice kind, `email_failing` (entity_type `email`), goes to admins when notification emails stop. It has no actor; show it as "Workloop paused notification emails" with its `title`, and open the web's Settings → Email (or just the inbox) when tapped.

