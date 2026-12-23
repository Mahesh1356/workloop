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
