# Meetings and the calendar

The **Calendar** shows the meetings your team scheduled in Workloop, week by week, with who is in each one and who is in a meeting right now. Anyone in the workspace except guests can open it and schedule a Google Meet or Microsoft Teams meeting.

## Schedule a meeting

1. Open **Calendar → Accounts** and connect your Google or Microsoft account (once).
2. Press **New meeting**, give it a title, a time and the people to invite, and press **Schedule**.

Workloop makes the event in your own Google or Outlook calendar with a video link. Everyone invited gets a notification in Workloop, a browser notification if they turned those on, and the usual invitation email from Google or Microsoft. The organizer can cancel the meeting from the Calendar, which also cancels it in Google or Outlook.

## Who sees what

- Workspace members see every meeting made in Workloop: its title, time and people.
- Only the people in a meeting see its **Join** link and description.
- Workloop doesn't read or show anything else in your calendar. Google's permission lets it manage events on calendars you own; Microsoft has no narrower permission than reading and writing your calendar.
- Titles, times, descriptions and the email addresses of the people invited are sent to Google or Microsoft.
- Sign-ins are stored encrypted with a key made from `WORKLOOP_SECRET`. **Disconnect** deletes them.

If you change or delete the event in Google or Outlook, Workloop doesn't notice. Cancel it in Workloop instead.

## Set it up (admins)

Workloop uses your own app at Google or Microsoft. Open **Settings → Meetings**, choose a card and copy its **Redirect address**.

### Google Meet

1. In [Google Cloud Console](https://console.cloud.google.com), create a project and enable the **Google Calendar API** under **APIs & Services → Library**.
2. Set up the **OAuth consent screen**. With Google Workspace choose **Internal**, so only your company can use it and Google doesn't need to review it. With **External**, add your team as test users; while the app is in testing, people have to connect again every 7 days.
3. Under **Data access**, add the scope `https://www.googleapis.com/auth/calendar.events.owned`.
4. Create a client of type **Web application** and add the redirect address under **Authorized redirect URIs**.
5. Paste the client ID and secret in Workloop, save, and turn it on.

### Microsoft Teams

Needs work or school accounts with Teams. Personal Microsoft accounts can't make Teams meetings this way.

1. In [Microsoft Entra](https://entra.microsoft.com), open **App registrations → New registration**. Under **Redirect URI** choose **Web** and paste the redirect address.
2. Copy the **Application (client) ID** and **Directory (tenant) ID**.
3. Under **API permissions**, add the delegated Microsoft Graph permissions `Calendars.ReadWrite`, `offline_access`, `openid`, `email` and `profile`. Your company may need an admin to grant consent.
4. Under **Certificates & secrets**, make a client secret and copy its **Value**.
5. Paste them in Workloop, save, and turn it on. Client secrets expire, so note the date.

If you change `WORKLOOP_SECRET`, enter the client secrets again, and everyone has to connect again.
