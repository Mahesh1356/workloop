# Automations

Automations are flows that act on tickets by themselves: "when a bug is created with Urgent priority, assign it to the project lead and tell the team in Slack". Each project has its own flows, in the project's **Automations** tab.

## Who can make flows

Everyone in a project can see its flows and their run logs. Project admins, and anyone whose role has the **Manage automations** permission (Settings › Roles), can create, change, turn on and delete flows. A flow can only do what its maker is allowed to do: a flow can't move tickets into a project its maker can't edit.

Workspace admins control automations for the whole workspace in **Settings › Automations**:

- **Run automations** pauses every flow at once. Nothing is lost.
- **Let AI turn flows on** (off by default). Flows that someone's own Claude or ChatGPT makes or changes are always saved switched off. With this on, the AI can also turn a flow on, but only for people who can manage automations in that project, and only after the person says yes.
- **Keep run logs for** (30 days by default). Logs are stored in your own database; Supabase's free plan includes 500 MB, so longer logs use more of it.

A project can also **Pause all** its flows from its Automations tab.

## Building a flow

Open **Automations › New flow**, start from a template or from scratch, and build the flow on the canvas:

| Step | What it does |
| --- | --- |
| **Trigger** | When the flow starts: ticket created or changed, status changed, assigned, comment added, form submitted, due soon, overdue, not changed for a while, all sub-tasks done, pull request activity, sprint started or completed, on a schedule, from an incoming webhook, or by hand from a ticket's **More actions** menu. |
| **Condition** | Only go on if the ticket matches (field checks, who made the change, or any WQL query). Has a Yes and a No path. |
| **Action** | Change status, assign (a person, the reporter, the lead, whoever made the change, or people in turn), set priority, due date or a field, add or remove labels, comment, create a ticket or sub-task, move to a sprint, add watchers, notify people, post to a chat channel, or call a webhook. Messages can use smart values such as `{{ticket.key}}`, `{{ticket.title}}` and `{{now+7d}}`. |
| **Approval** | Wait for a person to approve or reject (they get a notice and buttons on the ticket), with a time limit. |
| **Wait** | Wait for a time (up to 30 days), or until the ticket matches a condition. |

**Test** runs the flow on a ticket without changing anything and shows what each step would do. New flows start switched off: turn them on with the switch when the test looks right.

Changes a flow makes show in the ticket's history as **Workloop · flow name**.

## Templates

The templates gallery has ready-made flows (due date reminder, pull request merged → Done, all sub-tasks done → parent Done, stuck in progress nudge, urgent bug alert, unassigned tickets on Monday, form tickets labelled, sprint close moves unfinished work, approval before Done). A template is copied into the project as a new flow that starts off. Teams can save any flow as a template for other projects (**… › Save as template**).

## Safety

- **Loops:** a flow that would start itself again on the same ticket, directly or through other flows, is stopped for that one run and project admins get a notice. Other runs go on as usual.
- **Busy flows:** a flow that runs more than 100 times in an hour keeps running, and project admins get a notice once an hour.
- **Failures:** a step that fails is tried again after 1, 5, 30 and 120 minutes; if it still fails, the run is marked failed and admins hear about it. The run log shows every step.

## Due date reminders

Anyone can turn on reminders for their own tickets in **Settings › Notifications › Due date reminders** (on the day, or 1 to 7 days before). Projects can also add the **Due date reminder** template to remind every assignee.

## Incoming and outgoing webhooks

A flow with the **Incoming webhook** trigger gets its own secret address. Another app POSTs JSON to it; the body is available as `{{webhook.body.some.field}}`, and `"ticket": "KEY-12"` runs the flow on that ticket. Make a new address from the flow's menu if one leaks.

The **Call a webhook** action POSTs JSON to any public https address.

Chat and webhook channels (project **Integrations › Notifications**) can now also follow **Ticket changed (any field)**, with the list of changed fields, and **Ticket deleted**. Every ticket in a webhook body now carries its id, type, labels, dates, story points, sprint, parent and reporter.

## With your own AI (Claude, ChatGPT)

Through the [AI connection](ai-connection.md), a person's own Claude or ChatGPT can build and change flows, test them, read run logs, copy templates, check and run WQL queries, count tickets by any field, and add or change dashboard widgets, all as that person. Open pages update by themselves within a few seconds.

The **Ask AI** button at the bottom right of every page opens Claude or ChatGPT in a new tab with a ready prompt that names the project or ticket you're on. Hide it with its ×, and bring it back in Settings › Profile.

## REST API with personal tokens

Personal access tokens (Settings › Profile › AI connection) also work with the REST API at `/api/v1`, for scripts, n8n, Make or Zapier:

```bash
curl -H "Authorization: Bearer wl_pat_…" https://your-workloop.example.com/api/v1/me
```

They have the same permissions (Read, Write, Delete), switches and limits as the AI connection, and can't reach sign-in, tokens or secrets.
