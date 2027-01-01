# Meetings and the calendar

The **Calendar** shows your team's month: meetings and out of office from everyone's Google or Outlook calendar, and meetings scheduled in Workloop. It shows who is in each meeting and who is in a meeting right now. Anyone in the workspace except guests can open it and schedule a Google Meet, Microsoft Teams or Zoom meeting.

A day shows up to three items. When there are more, **+N more** opens the rest of that day beside it. On a phone, the Calendar shows the month as a list of days.

## What shows on the Calendar

Workloop reads each member's **main calendar**, from the week before the first of this month to about a month ahead, and keeps only:

- **Meetings:** events with at least one other person invited (or someone else as organizer), or with a Meet, Teams, Zoom or Webex link. In-person meetings with other people count too.
- **Out of office:** Google's _Out of office_ events and Outlook events set to show as _Away_, including whole days.

These are always left out:

- other all-day events
- personal blocks with nobody else and no link, such as "Lunch" or "Write report"
- focus time, working location and birthdays
- Gmail's flight and hotel events
- meetings the person declined, and cancelled ones

A meeting in several members' calendars shows once, with everyone in it. People from outside the workspace are counted ("and 2 guests"), but their email addresses aren't kept.

Changes reach Workloop within seconds: Google and Microsoft tell Workloop when a calendar changes, and Workloop reads it again. As a backup, every calendar is read again every 10 minutes. On a server without a public `https://` address (such as localhost), only the backup runs.

## Who sees what

- **People in a meeting** see its title, time, description, the people in it, and **Join**.
- **Everyone else** in the workspace sees **Meeting**, the time, and who is in it. This applies to meetings scheduled in Workloop too.
- **Out of office** shows as _Out of office · Name_ to everyone. Only the person sees their own title, such as "Vacation".
- Guests (clients in the portal) see nothing.
- Workloop stores titles, times, descriptions (up to 2,000 characters), join links, and which members are in each event. It doesn't store attachments, outside guests' emails, or other calendars.
- Sign-ins and keys are stored encrypted with a key made from `WORKLOOP_SECRET`. **Disconnect** deletes them and takes the person's calendar off.

## Schedule a meeting

1. Open **Calendar → Accounts** and connect your Google, Microsoft or Zoom account (once).
2. Press **New meeting**, give it a title, a time and the people to invite, choose where, and press **Schedule**.

- **Google Meet or Teams:** Workloop makes the event in your own calendar with a video link, and Google or Microsoft emails the invitations.
- **Zoom:** Workloop makes the Zoom meeting, then an event in your connected Google or Outlook calendar that carries the Zoom link, so the invitations go out from there. Without a connected calendar, people are told only in Workloop.

Everyone invited also gets a notification in Workloop, and a browser notification if they turned those on. The organizer can cancel the meeting from the Calendar, which also cancels it in Google, Outlook or Zoom. If the organizer moves, renames or deletes a Workloop meeting in Google or Outlook, Workloop follows. A deleted one is cancelled, and the people invited are told.

## Set it up (admins)

Workloop uses your own app at Google, Microsoft or Zoom. Open **Settings → Meetings**, choose a card and copy its **Redirect address**.

There are two ways to get everyone's meetings on the Calendar:

- **Company-wide access (recommended):** an admin allows it once for Microsoft 365 or Google Workspace, and nobody has to connect. Workloop reads only members' calendars, matched by email.
- **Personal Connect:** each person connects their own account under **Calendar → Accounts**. This works for anyone, including personal Gmail accounts.

### Google

1. In [Google Cloud Console](https://console.cloud.google.com), create a project and enable the **Google Calendar API** under **APIs & Services → Library**.
2. Set up the **OAuth consent screen**. With Google Workspace choose **Internal**, so only your company can use it and Google doesn't need to review it. With **External**, add your team as test users. While the app is in testing, people have to connect again every 7 days. Reading calendars is a _sensitive_ permission, so people outside a Workspace see an "unverified app" warning until Google reviews the app.
3. Under **Data access**, add the scopes `https://www.googleapis.com/auth/calendar.events.owned` and `https://www.googleapis.com/auth/calendar.events.readonly`.
4. Create a client of type **Web application** and add the redirect address under **Authorized redirect URIs**.
5. Paste the client ID and secret in Workloop, save, and turn it on.

People who connected Google before calendar reading was added see **Connect again** in Accounts, so their meetings show.

**Company-wide access for Google Workspace:**

1. In the same project, open **IAM & Admin → Service accounts**, create one, and under **Keys → Add key → JSON** download its key.
2. Copy the service account's **Client ID** (a long number). In [Google Admin](https://admin.google.com), open **Security → Access and data control → API controls → Manage domain-wide delegation**, press **Add new**, paste the client ID, and add the scope `https://www.googleapis.com/auth/calendar.events.readonly`.
3. In Workloop, under **Company-wide access**, paste the whole key file and your email domains (for example `company.com`), save, and turn it on.

Members whose email is in those domains show without connecting. Keep the key safe: it can read the calendar of anyone in the domains.

### Microsoft Teams and Outlook

Needs work or school accounts. Personal Microsoft accounts can't make Teams meetings this way.

1. In [Microsoft Entra](https://entra.microsoft.com), open **App registrations → New registration**. Under **Redirect URI** choose **Web** and paste the redirect address.
2. Copy the **Application (client) ID** and **Directory (tenant) ID**.
3. Under **API permissions**, add the delegated Microsoft Graph permissions `Calendars.ReadWrite`, `offline_access`, `openid`, `email` and `profile`. Your company may need an admin to grant consent.
4. Under **Certificates & secrets**, make a client secret and copy its **Value**.
5. Paste them in Workloop (with the tenant ID), save, and turn it on. Client secrets expire, so note the date.

**Company-wide access for Microsoft 365:**

1. In the same app registration, under **API permissions → Add a permission → Microsoft Graph → Application permissions**, add `Calendars.Read`.
2. In Workloop, under **Company-wide access**, press **Allow for the whole company** and sign in as a Microsoft 365 admin to approve it.
3. The permission covers every mailbox in the company, although Workloop reads only members' calendars. To limit it to a group, set up an [application access policy](https://learn.microsoft.com/graph/auth-limit-mailbox-access) in Exchange Online.

### Zoom

1. In the [Zoom App Marketplace](https://marketplace.zoom.us), open **Develop → Build App** and choose **General App** (user-managed).
2. Under **OAuth Information**, set the redirect address as the **OAuth Redirect URL** and add it to the allow list.
3. Under **Scopes**, add `meeting:write:meeting`, `meeting:delete:meeting` and `user:read:user`.
4. Paste the client ID and secret in Workloop, save, and turn it on. Until the app is published, add your team under **Local Test**.

If you change `WORKLOOP_SECRET`, enter the client secrets and the service account key again, and everyone has to connect again.
