# Workloop for phones: server side

What the Workloop phone app ([Mahesh1356/workloop-mobile](https://github.com/Mahesh1356/workloop-mobile)) calls on a Workloop server, from the release after 0.2.2. Everything else the app uses is the normal `/api/v1` API, with the same permissions as the web.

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
  "features": { "live": true, "push": false, "docContent": true }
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

## 9. Smaller things

- `GET /api/v1/me`: `user.role_name` (the person's workspace role, default or custom) and `dates` = `{ week_start, date_format, workspace_date_format, time_zone }`. `week_start` is 0 (Sunday) to 6; `date_format` is the person's own format, or the workspace's when they have none. These names stay put.
- `GET /api/v1/my-work` answers an `ETag`. Send it back as `If-None-Match`; when nothing changed the answer is 304 with no body, so keep the saved list.

## 10. Not built yet

- Push alerts for phones (`features.push` is false). The `app_sessions` table already has a `push_token` column for it.
- Links that open in the app (`/.well-known/apple-app-site-association` and `assetlinks.json`).
- SSO (`signIn.sso` stays empty).
