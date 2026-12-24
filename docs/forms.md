# Forms

Forms live in their own section in the left menu, like Docs. Use them for bug reports, design requests, IT requests, event sign-ups or anything else you'd use a Google Form for, and let Workloop turn the answers into tickets when you want.

## Building a form

**Forms › New form**, then add questions: short text, long text, dropdown, checkboxes, date, file upload (up to 3 files, 4 MB per response) and rating (3 to 10 stars). Each question can be required and can have help text. The form saves by itself as you type.

People with the **Create forms** workspace permission can make forms (owners, admins and members by default; change it in Settings › Roles). A form's responses and settings are seen by the person who made it and by workspace admins.

## Sharing

Every form has one link, `/f/<code>`, which never changes. In the **Sharing** tab choose who can fill it:

| Choice | Who can fill it |
| --- | --- |
| Workspace members | Anyone signed in to your workspace, except guests |
| One project's members | People who can see the project you pick, guests included |
| Anyone with the link | Anyone, without signing in |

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

## For later: filling forms from Slack and Teams

The database keeps where each response came from (`form_responses.source`: web today; slack, teams or api later) and room for source details, so a Slack or Teams "Fill form" button can be added without changing the tables.
