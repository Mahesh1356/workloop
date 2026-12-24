# Updating Workloop

Nothing updates by itself. You decide when to install a new release.

To update without the one-click update, from your own computer or on a host other than Vercel, see [Updating by hand](manual-update.md).

## How you hear about releases

Twice a day Workloop asks GitHub for the newest release of the official repository (`WORKLOOP_RELEASES_REPO`, default `Mahesh1356/workloop`). When it is newer than the version you run, owners and admins see a banner:

> Workloop 1.3.0 is available. What's new · **Update** · Skip this version

- **What's new** shows the release notes.
- **Skip this version** hides the banner until the next release.
- A **security release** shows a banner that can't be hidden. It still waits for you to click Update.

You can also check in **Settings → Updates** (with a "Check now" button).

## One-click updates (recommended)

Connect GitHub once, and **Update now** in the banner or in **Settings → Updates** installs a release from inside Workloop.

1. In **Settings → Updates → One-click updates**, press **Create a GitHub token**. GitHub opens its form with **Actions: Read and write** already chosen.
2. Under **Repository access**, pick **Only select repositories** and choose your copy of Workloop. Generate the token.
3. Paste it into Workloop with your repository's name (on Vercel it's filled in for you) and press **Connect GitHub**.

Workloop checks the token, keeps it encrypted (with `WORKLOOP_SECRET`) and never shows it again. The token can only start and read GitHub Actions in that one repository: it can't change your code. When you press **Update now**, Workloop starts the same **Update Workloop** action described below and shows its progress; when the new version is live, it offers to reload.

**Automatic updates** (off by default): once connected, you can turn on **Install new releases automatically**. Then the daily job (Vercel Cron, which needs `CRON_SECRET`) installs the newest release once a day if there is one.

Limits:
- It works when your Workloop deploys from a GitHub repository, as Vercel's one-click deploy sets up. Hosts that don't build from GitHub need the manual way.
- If a release changes files under `.github/workflows/`, the action still needs `WORKLOOP_UPDATE_TOKEN` once (see the known limit below); the release notes say so.
- If you changed Workloop's code and the release conflicts, the action opens a pull request instead of merging. Merge it on GitHub to finish.
- To stop, press **Disconnect**, and delete the token on GitHub too.

## Installing an update by hand

Vercel copied Workloop into your GitHub account, so updates are merged into *your* copy by a GitHub Action that ships with Workloop: **Update Workloop** (`.github/workflows/update-workloop.yml`).

1. Click **Update** in the banner. If `WORKLOOP_DEPLOY_REPO` is set (e.g. `acme/workloop`), this opens the action's page in your repo. Otherwise open your repo on GitHub → **Actions** → **Update Workloop**.
2. Click **Run workflow**, type the version from the banner (e.g. `1.3.0`) and run it.
3. The action fetches the release tag and merges it into your default branch. Vercel sees the new commit, runs the database migrations and deploys.

Before updating, you may want to back up your database: see [Back up the database](manual-update.md#2-back-up-the-database). If an update causes trouble, you can go back to the version you had: see [Go back to the version you had](manual-update.md#go-back-to-the-version-you-had).

### How the update is applied

Vercel's copy of Workloop is a fresh repository: its history isn't linked to Workloop's. So the action doesn't do a plain `git merge`. It works out which Workloop code your copy is built on: if you have updated before, the release you installed last (the tag for the version in your `package.json`); if not, the exact Workloop commit your copy was deployed from (the one whose files match your copy's first commit), because Vercel copies `main` as it is on deploy day, which can be newer than the last release. Then it compares three things (that starting point, your copy, the new release) and adds the result to `main` as **one new commit**. None of Workloop's own history is pushed to your repository.

### If you changed Workloop's code

Your changes are kept when they don't touch the same lines as the release. If they do, the action **doesn't touch your main branch**. It opens a pull request named "Update Workloop to vX.Y.Z" whose files carry conflict markers (`<<<<<<<` / `>>>>>>>`), and lists those files. Keep what you need, remove the markers (GitHub's editor works for small ones), then merge.

### First time: add the action and allow it to run

1. **Add the workflow file.** Vercel's copy can leave out the `.github/workflows` folder, so your repository may not have the **Update Workloop** action yet. If **Actions** shows no "Update Workloop", add the file once: in your repository, **Add file → Create new file**, name it `.github/workflows/update-workloop.yml`, paste the contents of [update-workloop.yml](https://github.com/Mahesh1356/workloop/blob/main/.github/workflows/update-workloop.yml) and commit it to `main`. Settings → Updates tells you if it's missing.
2. **Allow it to run.** Go to your repo → **Actions** and enable workflows if asked. Check **Settings → Actions → General → Workflow permissions** is set to **Read and write permissions**, with "Allow GitHub Actions to create and approve pull requests" ticked (for the conflict case).

### Workflow files and the built-in token

The token GitHub gives an action (`GITHUB_TOKEN`) can't change files under `.github/workflows/`. So the update **leaves your copy's workflow files as they are** and never adds Workloop's own CI workflow (it's for developing Workloop and isn't needed in your copy). The run summary lists any workflow file you have that the release changed.

To update those too (for example a newer `update-workloop.yml`), either copy the new file by hand as in step 1 above, or add a token once:

1. create a fine-grained personal access token for your repo with **Contents: read and write** and **Workflows: read and write**,
2. add it as a repository secret named `WORKLOOP_UPDATE_TOKEN` (Settings → Secrets and variables → Actions).

The action then updates the workflow files your copy already has.

## What happens to the database

Each release only *adds* to the database (new tables, nullable columns, indexes). Renames and removals wait at least one release. Migrations run during the Vercel build inside transactions; if one fails, the build fails and the running version keeps working.

## Updating by hand (advanced)

This works when your repository was cloned or forked from Workloop's, so the histories are linked. For a copy made by Vercel's deploy button, a plain `git merge` reports every file as a conflict: use the action above, or the `git merge-tree` steps in [Updating by hand](manual-update.md#a-your-copy-was-made-by-vercels-deploy-button).

```bash
git remote add upstream https://github.com/Mahesh1356/workloop.git
git fetch upstream --tags
git merge v1.3.0
git push
```
