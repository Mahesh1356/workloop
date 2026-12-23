# Integrations

## GitHub and Bitbucket

Link commits, branches and pull requests to tickets. Mention a ticket key such as `WL-12` in a branch name, a commit message or a pull request title, and it shows in the ticket's **Development** section. Each repository sends a webhook to Workloop; there's no app to install. Works with **GitHub** and **Bitbucket Cloud** (Bitbucket Data Center isn't supported).

In a project, open **Integrations** → **Connect a repository** (project admins), pick GitHub or Bitbucket, and copy the address and secret it shows. The secret is shown once; generate a new one from the connection's menu if you lose it.

**GitHub:** repository **Settings → Webhooks → Add webhook**. Paste the **Payload URL**, set **Content type** to `application/json`, paste the **Secret**, choose **Let me select individual events**, tick **Pull requests** and **Pushes**, keep **Active** ticked, then **Add webhook**. GitHub sends a ping right away, and the connection shows as connected.

**Bitbucket Cloud:** open the repository, choose **More actions (…)** next to its name, then **Settings → Webhooks** (under Workflow) **→ Add webhook**. Give it a title, paste the **URL** and the **Secret** (paste Workloop's; don't use Generate secret), choose **Choose from a full list of triggers**, tick **Repository → Push** and **Pull Request → Created, Updated, Merged, Declined**, then **Save**.

Options per connection:

- **Move tickets to Done when the pull request merges** (on by default).
- **Also on "fixes WL-12" commits** pushed to the main branch.

Limits: Bitbucket sends at most the 5 newest commits of each push, so older commits in a big push aren't linked (the branch and pull request still are). GitHub sends up to 2048, and Workloop links the newest 200. Deliveries over 4.5 MB are refused, which is Vercel's request limit.

History shows these changes as made by GitHub or Bitbucket, and follows the history on/off switch. Each connection lists its recent deliveries so you can see what arrived and why something was ignored.

## Chat and webhook notifications

Post updates to **Slack**, **Microsoft Teams**, **Discord** or **Google Chat**, or send them to your own server as signed JSON. Each channel is an incoming webhook from that app, so there's no app to register and it works for self-hosted Workloop too.

- **Projects:** open **Integrations** → **Chat and webhook notifications** → **Add channel**. Events: ticket created, status changed, ticket assigned, new comment, sprint started and sprint completed. People whose role has **Manage integrations** can set it up (project admins by default).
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

Workloop queues a notification in the same database change that caused it, so changes from the app, the API, the AI connection and GitHub or Bitbucket all notify the same way. It sends right after the request that made the change. A failure is retried after 1, 5 and 30 minutes, then 2 and 12 hours. A `404`, `410`, `401` or `403` answer stops retries at once, because it usually means the webhook was deleted.

Retries go out the next time anyone changes something in Workloop or opens a delivery log, and in the daily cron run. To send retries on time while nobody is using the app, call this every few minutes from any scheduler:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://YOUR-SITE/api/v1/cron/notifications
```

Each channel's **Delivery log** shows the last 50 deliveries with the app's answer, and **Send again** for failed ones. Sent entries are kept 30 days.

Workloop refuses webhook addresses that point to private or local networks in production. Plain `http://localhost` works for the generic webhook only when running `npm run dev`.
