# Integrations

Each project's **Integrations** tab lists every app Workloop works with (14 today), whether each is connected and how to set it up:

| Kind | Apps | Where it's set up |
| --- | --- | --- |
| AI apps | Claude, ChatGPT, Claude Code, Grok Build (Cursor), VS Code, Antigravity | Workspace-wide: see [AI connection](ai-connection.md) |
| Code | GitHub, Bitbucket Cloud | Per project (below) |
| Chat and support | Slack, Microsoft Teams, Discord, Google Chat, Intercom | Channel updates per project (below); the Slack, Teams and Intercom apps in Settings › Chat apps |
| Developers | Webhooks (signed JSON) | Per project (below) |

**Open a card** to see that app in a side panel. If it isn't connected, the panel shows how to set it up. Once it is, it shows its connections (repositories, channels or your AI app sign-ins) with their status, last activity and any failures, plus Edit, Send test, Remove and **Add another**. A card also shows how many it has ("2 repositories", "3 channels") and a warning when one is failing. The card's own button is a shortcut: **Set up** or **Add channel** opens the panel on the add form. Everything happens inside the panel, with no window on top of it: the add form, the webhook address and secret shown once, edit, the delivery log and remove. The filters choose a kind (AI apps, Code, Chat and support, Developers) and **Connected** or **Not connected**.

Logos come from each company's own files or Simple Icons and are listed with their sources in `public/brands/README.md`. OpenAI, Microsoft and Google ask for permission before others use their logos, so ChatGPT, Teams, VS Code, Google Chat and Antigravity show a plain icon and their name. Cursor became Grok Build on 30 November 2026, so it shows a plain icon too.

## GitHub and Bitbucket

Link commits, branches and pull requests to tickets. Mention a ticket key such as `WL-12` in a branch name, a commit message or a pull request title, and it shows in the ticket's **Development** section. Each repository sends a webhook to Workloop; there's no app to install. Works with **GitHub** and **Bitbucket Cloud** (Bitbucket Data Center isn't supported).

In a project, open **Integrations** and press **Set up** on the GitHub or Bitbucket card (project admins), or open the card, fill in the form in the side panel, press **Create connection**, and copy the address and secret it shows there. The secret is shown once; generate a new one from the connection's menu if you lose it.

**GitHub:** repository **Settings → Webhooks → Add webhook**. Paste the **Payload URL**, set **Content type** to `application/json`, paste the **Secret**, choose **Let me select individual events**, tick **Pull requests** and **Pushes**, keep **Active** ticked, then **Add webhook**. GitHub sends a ping right away, and the connection shows as connected.

**Bitbucket Cloud:** open the repository, choose **More actions (…)** next to its name, then **Settings → Webhooks** (under Workflow) **→ Add webhook**. Give it a title, paste the **URL** and the **Secret** (paste Workloop's; don't use Generate secret), choose **Choose from a full list of triggers**, tick **Repository → Push** and **Pull Request → Created, Updated, Merged, Declined**, then **Save**.

Options per connection:

- **Move tickets to Done when the pull request merges** (on by default). This moves the tickets named in the pull request's title, branch name or description, and also those named in commit messages pushed to its branch since that branch was last merged. So a pull request with several tickets closes them all, even when only its commits name them.
- **Also on "fixes WL-12" commits** pushed to the main branch.

Limits: Bitbucket sends at most the 5 newest commits of each push, so older commits in a big push aren't linked (the branch and pull request still are). GitHub sends up to 2048, and Workloop links the newest 200. Deliveries over 4.5 MB are refused, which is Vercel's request limit.

History shows these changes as made by GitHub or Bitbucket, and follows the history on/off switch. Each connection lists its recent deliveries so you can see what arrived and why something was ignored.

## Chat and webhook notifications

Post updates to **Slack**, **Microsoft Teams**, **Discord** or **Google Chat**, or send them to your own server as signed JSON. Each channel is an incoming webhook from that app, so there's no app to register and it works for self-hosted Workloop too.

- **Projects:** open **Integrations** and press **Add channel** on the app's card. The side panel opens on that app's form, and the channel then shows in the same panel. Events: ticket created, status changed, ticket assigned, new comment, sprint started and sprint completed. People whose role has **Manage integrations** can set it up (project admins by default).
- **Docs spaces:** space settings → **Notifications**. Event: doc created. Space admins can set it up.

Pick the app, follow the steps shown, paste the webhook address, choose the updates, then use **Send test**. Workloop encrypts the address with a key made from `WORKLOOP_SECRET` and never shows it again; the list shows only a short hint such as `hooks.slack.com/…a1b2`. If you change `WORKLOOP_SECRET`, edit each channel and paste its address again.

### Getting the webhook address

- **Slack:** go to api.slack.com/apps → **Create New App → From scratch**, name it and pick your workspace. Open **Incoming Webhooks**, turn on **Activate Incoming Webhooks**, choose **Add New Webhook to Workspace**, pick the channel and allow it, then copy the URL (`https://hooks.slack.com/services/…`). For a private channel, join it first.
- **Microsoft Teams:** in the channel, choose **More options (…)** → **Workflows**, pick **Send webhook alerts to a channel**, check the team and channel, **Save**, and copy the webhook link. The old Office 365 "Incoming Webhook" connector was retired in 2026; Workloop sends an Adaptive Card, which Workflows webhooks accept.
- **Discord:** open the channel's settings (**Edit Channel**) → **Integrations → Webhooks → New Webhook**, then **Copy Webhook URL**. You need the Manage Webhooks permission.
- **Google Chat:** open the space in a browser, click the space name → **Apps & integrations → Add webhooks**, name it and save, then copy the link. Needs a Google Workspace Business or Enterprise account where webhooks are allowed. Updates about one ticket stay in one thread.
- **Webhook:** any `https://` address.

### Generic webhook format

Workloop sends `POST` with `Content-Type: application/json` and these headers:

| Header | Meaning |
| --- | --- |
| `X-Workloop-Event` | For example `ticket.status_changed` |
| `X-Workloop-Delivery` | Unique id; the same id is sent again on retries |
| `X-Workloop-Timestamp` | Unix seconds |
| `X-Workloop-Signature` | `sha256=` + HMAC-SHA256 of `timestamp + "." + raw body`, hex, using the channel's signing secret |

```json
{
  "id": "0193f2c4-…",
  "event": "ticket.status_changed",
  "created_at": "2026-12-23T10:15:00Z",
  "actor": "Ana",
  "test": false,
  "data": {
    "project": { "key": "WL", "name": "Web" },
    "ticket": { "key": "WL-12", "title": "Fix login", "status": "In progress", "assignee": "Ben", "url": "https://your-site/p/WL/items/12" },
    "from_status": "To do"
  }
}
```

Checking the signature in Node:

```js
import { createHmac, timingSafeEqual } from "node:crypto";

function fromWorkloop(req, rawBody, secret) {
  const ts = req.headers["x-workloop-timestamp"];
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // older than 5 minutes
  const want = "sha256=" + createHmac("sha256", secret).update(`${ts}.${rawBody}`).digest("hex");
  const got = req.headers["x-workloop-signature"] ?? "";
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
```

The signing secret is shown once when you add the channel. Make a new one from the channel's menu; the old one stops working at once.

### Delivery, retries and the log

Workloop queues a notification in the same database change that caused it, so changes from the app, the API, the AI connection and GitHub or Bitbucket all notify the same way. It sends right after the request that made the change. A failure is retried after 1, 5 and 30 minutes, then 2 hours, then stops. A `404`, `410`, `401` or `403` answer stops retries at once, because it usually means the webhook was deleted.

Retries also go out on a schedule: on every deploy, the migration step asks the database (Supabase's `pg_cron` and `pg_net`) to call `/api/v1/cron/notifications` every 2 minutes. There's nothing to set up; it uses a key made from `WORKLOOP_SECRET`. If those extensions aren't available, retries go out the next time anyone changes something in Workloop. To call it from your own scheduler, or right now:

```bash
npm run notify:send
# or, with CRON_SECRET set:
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-SITE/api/v1/cron/notifications
```

Each channel's **Delivery log** shows the last 50 deliveries with the app's answer, and **Send again** for failed ones. Sent entries are kept 30 days.

Workloop refuses webhook addresses that point to private or local networks in production. Plain `http://localhost` works for the generic webhook only when running `npm run dev`.

## Notification emails

An admin connects one email account (SMTP) for the whole workspace in **Settings → Email**; the [email guide](https://workloop.seozial.com/docs/email) has steps for each provider. Then:

- **What's sent:** the same notices as the inbox (assigned, mentions, comments and changes on tickets you watch), as transactional emails. Nothing is sent for your own changes.
- **Grouping:** at most one email per person every 5 minutes. Notices you read in the app before the email goes out are left out; if nothing is left, no email is sent. Notices from before the connection was set up, or older than a day, are never emailed.
- **Each person chooses** in **Settings → Notifications → Email**: emails on or off, and which kinds. Every email has an unsubscribe link (and the one-click unsubscribe headers Gmail and Yahoo use); unsubscribing turns emails off, and the same switch turns them back on.
- **Retries:** 1, 5 and 30 minutes, then 2 hours. An address the server refuses affects only that email.
- **If the connection breaks** (a wrong or changed password, a revoked key), the connection shows **Failing**, sending pauses and admins get a notice in the app. Waiting emails go out once an admin fixes it in **Settings → Email**.

## Chat apps: Slack, Microsoft Teams and Intercom (two-way)

These let people create tickets from where they talk, and see ticket previews there. Each uses an app that your workspace owns, so its secrets stay with you. Set them up in **Settings → Chat apps** (people whose role has **Manage workspace settings**). Workloop must be on a public https address (its site address, see Settings → General), and the server needs `SUPABASE_JWT_SECRET`, because tickets are created as the person who asked, with their own permissions.

People are matched to Workloop by **email address**. Someone whose chat email isn't a Workloop account gets a reply saying so, and nothing is created. All secrets are encrypted with a key made from `WORKLOOP_SECRET`; the settings page shows only whether each one is saved.

### Slack app

1. Go to api.slack.com/apps → **Create New App → From an app manifest**, pick your workspace, and paste the manifest from Settings → Chat apps (**Copy manifest**). It adds the `/workloop` command, the message and global shortcuts, link previews for your Workloop address, and these bot scopes: `commands`, `chat:write`, `links:read`, `links:write`, `users:read`, `users:read.email`. One request URL handles everything.
2. Add the icon: choose **Download icon** next to Copy manifest, then in your app's **Basic Information → Display Information** choose **Add App Icon** and upload it. Slack doesn't let a manifest set the icon, so this one step is by hand; the manifest already sets the background colour (`#0c0c0e`).
3. **Install to Workspace**.
4. Copy the **Signing Secret** (Basic Information) and the **Bot User OAuth Token** (OAuth & Permissions, starts with `xoxb-`) into Workloop and save. Workloop checks the token with Slack. Then turn Slack on.

What people can do:

- `/workloop WL Fix the login page` creates a ticket in project WL; without a key it uses the default project; `/workloop` alone opens a form; `/workloop help` explains.
- On any message: **More actions (⋯) → Create Workloop ticket** opens the form with the message filled in and a link back to it.
- Pasting a Workloop ticket link shows its title, status and assignee. Tickets in private projects show only their key, because everyone in the channel sees the preview.

Workloop checks every request with Slack's signature (`X-Slack-Signature`, HMAC-SHA256 over `v0:timestamp:body`, within 5 minutes) and ignores other Slack workspaces.

### Microsoft Teams bot (optional)

Plain Teams notifications only need a Workflows webhook (see above). The bot adds two-way use and needs an Azure subscription:

1. In the Azure portal, **Create a resource → Azure Bot**. Choose **Single Tenant** and create a new Microsoft App ID. (Microsoft stopped offering new multi-tenant bots on July 31, 2025.)
2. In the bot's **Configuration**, set **Messaging endpoint** to the URL shown in Settings → Chat apps, and copy the **Microsoft App ID** and **App Tenant ID**.
3. Next to the App ID choose **Manage → Certificates & secrets → New client secret** and copy its value.
4. Under **Channels**, add **Microsoft Teams**.
5. Paste the App ID, tenant ID and secret into Workloop and save (Workloop gets a token from Microsoft to check them), then turn Teams on.
6. **Download the Teams app** and upload it in Teams (**Apps → Manage your apps → Upload an app**), or have your Teams admin upload it for the organization.

The Teams app you download already has the Workloop icons in it, so there's nothing to upload for the icon.

What people can do:

- Mention the bot: **@Workloop create WL Fix the login page** (or without a key, for the default project). **@Workloop help** explains.
- On any message: **More actions (…) → Create Workloop ticket**, with a title and project key.
- Pasting a Workloop ticket link shows a preview card.

Every request from Teams carries a Bot Connector token. Workloop checks it against Microsoft's published keys (issuer `https://api.botframework.com`, audience = your App ID, signature, expiry, the key's endorsement for the channel, and that the token's `serviceUrl` matches the request), refuses other Microsoft 365 organizations, and only calls Microsoft's own connector hosts.

### Intercom

1. In Intercom, open **Settings → Integrations → Developer Hub** and create an app for your workspace.
2. Copy the **Access token** (Authentication) and the **Client secret** (Basic information) into Workloop, pick your data region (US, Europe or Australia) and save. Workloop checks the token and learns which admin it posts as.
3. In the app's **Webhooks**, paste the endpoint URL from Settings → Chat apps and subscribe to **conversation.admin.noted**. Then turn Intercom on.

In a conversation, a teammate writes a note:

- `workloop new WL Checkout fails on Safari` creates a ticket (the customer's first message goes in the description) and links the conversation. Without a key it uses the default project; without a title it uses the conversation's.
- `workloop link WL-12` links the conversation to an existing ticket the teammate can see.

Workloop answers with a note. After that, each status change of the ticket is noted in the conversation, and the ticket shows its linked conversations under **Intercom**. Webhooks are checked with Intercom's `X-Hub-Signature` (HMAC-SHA1 with the client secret).
