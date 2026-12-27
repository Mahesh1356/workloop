# Forms

Forms live in their own section in the left menu, like Docs. Use them for bug reports, design requests, IT requests, event sign-ups or anything else you'd use a Google Form for, and let Workloop turn the answers into tickets when you want.

## Building a form

**Forms › New form**, then add questions: short text, long text, dropdown, checkboxes, date, file upload (up to 3 files, 4 MB per response) and rating (3 to 10 stars). Each question can be required and can have help text. Drag a question by the handle at the top of its card to move it (or use the up and down arrows). The form saves by itself as you type.

### Publish

A new form is a **draft**: its link says it isn't published yet, and nobody can fill it. Press **Publish** when it's ready. After that, changes to the title, description and questions are still saved as you type, but people filling the form keep seeing the published version until you press **Publish changes**. The header shows **Unpublished changes** while there are some; **⋯ › Discard changes** goes back to the published version. **Preview** opens the link with your unpublished version so you can try it (sending is off there). Sharing, ticket settings, the thank-you text and Taking responses apply straight away.

When changes go live, a ticket field that was filled from a removed question (or one that changed to a kind that can't fill it) is cleared; check the Tickets tab afterwards.

API: `POST /api/v1/forms/:id/publish { version }` publishes; `DELETE /api/v1/forms/:id/draft { version }` discards. The form has `published_at` (null while it is a draft) and `draft` (the unpublished title, description and questions, or null).

People with the **Create forms** workspace permission can make forms (owners, admins and members by default; change it in Settings › Roles). A form's responses and settings are seen by the person who made it and by workspace admins.

## Sharing

Every form has one link, `/f/<code>`, which never changes. In the **Sharing** tab choose who can fill it:

| Choice | Who can fill it |
| --- | --- |
| Workspace members | Anyone signed in to your workspace, except guests |
| Members of chosen projects | People who can see any of the projects you pick (up to 20), guests included |
| Anyone with the link | Anyone, without signing in |

API: `access_project_ids` holds the projects. `access_project_id` is still returned (the first project) and still accepted (it sets a list of one), so older apps keep working.

Public visitors see a thank-you page only. A hidden spam-trap field quietly drops bot submissions, and each sender (person or address) can send at most 10 responses every 10 minutes per form. You can close a form at any time; its link then says it isn't taking responses.

## Turning responses into tickets

In the **Tickets** tab, tick **Create a ticket for every response** and pick the project (or make a new one), the status and the ticket type. Then choose which answers fill which ticket fields:

- **Title**: a question's answer, or "form title #number".
- **Description**: a question's answer, plus every answer as a list (on by default).
- **Priority**: a dropdown whose options are named Urgent, High, Medium or Low, or a fixed priority.
- **Due date**: a date question.
- **Assignee**: optional.

Without the checkbox the form works as a normal form. You can still press **Create ticket** on any single response in the **Responses** tab.

Tickets made from a form show a **Form** badge on boards and lists and a **From form** block on the ticket: the form's name, who sent it (or "Public visitor"), when, and where it was filled. Form managers also get a link to the original response. Lists, the timeline and saved views can filter by form, and the board has a "From forms" switch. The ticket's history shows "A form" for tickets the form created by itself.

## Responses

The **Responses** tab shows a table (newest first, with each response's ticket) and a summary with counts for choices, average ratings and recent text answers. Open a response to see every answer and download its files. **Export CSV** downloads every response.

## Filling forms from Slack and Teams

First connect the Slack app or Teams bot in Settings › Chat apps. Then, on a form's **Sharing** tab:

- **Send to Slack** lists the channels Workloop can post in (public channels, and private channels the Workloop app was added to). **Send to Teams** lists the channels and group chats the Workloop bot is in. Pick one, add a short message if you like, and send.
- The post has a **Fill form** button and an **Open in browser** button. Fill form opens a Slack window or a Teams dialog with the form's questions. Forms with a file question or more than 20 questions only get Open in browser.
- When someone sends it, Workloop finds the Workloop person with the same email as their Slack or Teams account and checks they may fill the form, as on the web. Someone without a Workloop account can fill a **public** form only; their Slack or Teams name is saved with the response.
- If the form makes tickets, the ticket is made as usual, and Workloop replies under the post: who sent it, the ticket key and its status. For tickets in a private project, the reply shows only the key, because everyone in the channel can read it.
- In Slack, `/workloop form` lists the forms you can fill, and `/workloop form bug` finds forms by name. In Teams, mention the bot with **form** or **form bug**.
- Each response keeps where it came from (Slack or Microsoft Teams) and the channel, shown in the Responses tab and in the ticket's **From form** block. The same limit of 10 responses per person every 10 minutes applies.

Chat apps set up before Workloop 0.3.1 need a one-time update: paste the new Slack manifest and reinstall the app, and upload the new Teams app package. Settings › Chat apps explains both.
