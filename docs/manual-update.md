# Updating Workloop by hand

Use this guide when you don't want to use the one-click update, when it can't run, or when your Workloop isn't hosted on Vercel. For the one-click update, see [Updating](updating.md).

An update has five parts: check your version, back up the database, bring the new release's code into your copy, run the database changes, and deploy. On Vercel the last two happen by themselves when you push.

## 1. Check which version you run

Any of these works:

- In Workloop, open **Settings → Updates**. It says "Running 0.2.2" and shows the newest release.
- Open `https://YOUR-WORKLOOP-ADDRESS/api/health`. The `version` field is your version.
- In your repository, look at `"version"` in `package.json`.

Then read the notes of every release between your version and the new one, on the [releases page](https://github.com/Mahesh1356/workloop/releases). You can jump straight to the newest release: you don't have to install the ones in between. But if a release you skip has an **Updating from…** section, follow it too.

## 2. Back up the database

Each release only adds to the database (new tables, new optional columns, indexes), and every database change runs inside a transaction. A failed change undoes itself and your running Workloop keeps working. A backup is still a good habit before any update.

- **Supabase Pro and higher:** Supabase makes a daily backup for you. You can see it in the Supabase dashboard under **Database → Backups**. Nothing else to do.
- **Supabase Free:** there are no automatic backups. Make one yourself with `pg_dump` (part of PostgreSQL; its version must be the same as your Supabase database's or newer):

```bash
pg_dump "YOUR-CONNECTION-STRING" --format=custom --no-owner --no-privileges \
  --file=workloop-before-update.dump
```

Use the same connection string as `POSTGRES_URL_NON_POOLING` (Vercel → your project → Settings → Environment Variables, or Supabase → **Connect** → Session pooler). If it ends with something like `&supa=base-pooler.x`, remove that part, because `pg_dump` doesn't accept it. Keep the file somewhere safe.

Files people uploaded (pictures, attachments) live in Supabase Storage, not in this backup. Updates never touch them.

Restoring a backup replaces everything your team entered after it was made, so use it only if data was damaged. Supabase Pro restores from **Database → Backups**. To restore a `pg_dump` file, follow Supabase's guide [Backup and restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

## 3. Bring the new release into your copy

Workloop releases are tags in the official repository, like `v0.3.0`. Pick the way that matches how you made your copy.

You need [git](https://git-scm.com) 2.40 or newer (`git --version`), Node.js 22 or newer, and a terminal (on Windows, use Git Bash). In the commands below, replace `0.2.2` with **your** version and `0.3.0` with the **new** one.

### A. Your copy was made by Vercel's Deploy button

Vercel copies Workloop into a fresh repository whose history isn't linked to Workloop's, so a plain `git merge` reports every file as a conflict. Instead, you compare three things: the release you are on, your copy, and the new release. Your own code changes are kept. This is exactly what the one-click update does for you.

**1. Get your copy and the official releases.**

```bash
git clone https://github.com/YOUR-NAME/workloop.git
cd workloop
git remote add upstream https://github.com/Mahesh1356/workloop.git
git fetch upstream --tags
```

**2. Choose the base:** the Workloop version your copy is built on.

- **You have updated this copy before** (with the one-click update, the action, or this guide): it's the tag of your current version.

```bash
BASE=v0.2.2
```

- **This is the first update since you deployed:** Vercel copied Workloop's `main` branch on the day you deployed, which can include changes made after the last release. So use the exact Workloop commit your copy started from. This finds it:

```bash
FIRST=$(git rev-list --max-parents=0 HEAD | tail -n 1)
BASE=""
for c in $(git rev-list upstream/main); do
  if git diff --quiet "$c" "$FIRST" -- . ':(exclude).github/workflows'; then BASE=$c; break; fi
done
echo "${BASE:-not found}"
```

If it prints `not found`, use the tag of your current version instead (`BASE=v0.2.2`).

**3. Combine your copy with the new release.** Nothing in your repository changes until you push.

```bash
git merge-tree --write-tree --name-only --merge-base="$BASE" HEAD v0.3.0 > ../workloop-merge.txt
git read-tree -u --reset "$(head -n 1 ../workloop-merge.txt)"
sed -n '2,/^$/p' ../workloop-merge.txt     # files with conflicts (the list may be empty)
```

The first line of `workloop-merge.txt` is the combined result, and `git read-tree` puts it into your folder. The lines after it, up to the first empty line, are the files that need you.

**If the list is empty**, skip to step 5.

**4. Fix conflicts.** Open each listed file and look for the conflict markers `<<<<<<<`, `=======` and `>>>>>>>`. The part above `=======` is yours, the part below is the release's. Keep what you need and delete the markers. Then run `git add` on the file.

- `.github/workflows/update-workloop.yml` is often listed, because Vercel's copy can leave out the workflow files. Take the release's version: `git checkout v0.3.0 -- .github/workflows/update-workloop.yml`
- If `.github/workflows/ci.yml` appears, you can remove it with `git rm -q .github/workflows/ci.yml`. It only tests Workloop's own development and isn't needed in your copy.

**5. Save and push.** Check the update, save it and send it to GitHub:

```bash
git status                      # what changes
node -p "require('./package.json').version"   # should print the new version
git add -A
git commit -m "Update Workloop to v0.3.0"
git push origin main
```

Pushing to `main` starts the deploy on Vercel ([section 4](#4-run-the-database-changes-and-deploy)). If you'd rather look at the changes in a pull request first, push to a new branch instead (`git switch -c update-0.3.0`, then `git push origin update-0.3.0`) and merge it on GitHub. Note that Vercel builds a preview for that branch, and the preview build also runs the database changes, if the preview has the database settings. That's safe, because changes only add, but it does mean the database is updated before you merge.

### B. Your copy is a fork or a clone of Workloop

Your history is linked to Workloop's, so a normal merge works:

```bash
git remote add upstream https://github.com/Mahesh1356/workloop.git   # once
git fetch upstream --tags
git merge v0.3.0
git push origin main
```

If git reports conflicts, fix them as in step 4 of section A, then `git commit` and push.

### C. On GitHub only, without a computer

Run the **Update Workloop** action yourself: in your repository on GitHub, open **Actions → Update Workloop → Run workflow**, type the new version (like `0.3.0`) and run it. This is what the one-click update starts; [Updating](updating.md#installing-an-update-by-hand) explains the first-time setup.

## 4. Run the database changes and deploy

**On Vercel:** nothing to do. Vercel sees the new commit on `main` and builds it with `npm run vercel-build`, which runs the database changes first (`scripts/migrate.ts`) and then builds the app. If a database change fails, the build stops, nothing from that change is kept, and your current version stays live.

**On another host** (your own server, Docker, another platform), run these in your updated folder, with the same environment variables as your live site:

```bash
npm ci                              # install the packages this release needs
npm run db:migrate -- --dry-run     # optional: list the database changes it will make
npm run db:migrate                  # make the database changes
npm run build                       # build the app
```

Then restart Workloop the way you normally start it (for example `npm run start`, or restart your service or container).

`npm run db:migrate` reads the database address from `POSTGRES_URL_NON_POOLING` (or `DATABASE_URL`). It's safe to run more than once: changes that already ran are skipped, and two runs can't overlap.

## 5. Check that it worked

- Open `https://YOUR-WORKLOOP-ADDRESS/api/health`. It should show `"ok": true` and the new `version`.
- **Settings → Updates** should say "You're up to date" (press **Check now**).
- On Vercel, the build log shows lines like `[migrate] applied 20261224050000_forms.sql`, or `[migrate] Database is up to date`.
- Reload Workloop in the browser and open a project, a ticket and a page.

## If something goes wrong

### The build failed

Open the build log (on Vercel: **Deployments**, then the failed deployment). Your previous version is still live, so your team isn't affected.

- `[migrate] FAILED <file>`: that database change was undone. The message after it says why. Fix the cause (often the connection string or password, see [Troubleshooting](self-hosting.md#troubleshooting)), then redeploy.
- `[migrate] No database URL`: the Supabase integration isn't connected or `POSTGRES_URL_NON_POOLING` is missing.
- Any other error: if you changed Workloop's code, check the files you merged by hand for leftover conflict markers. Otherwise, [open an issue](https://github.com/Mahesh1356/workloop/issues) with the log.

### Go back to the version you had

Releases only add to the database, and Workloop waits at least one release before renaming or removing anything. So the version you had before still works with the updated database. You don't need to undo database changes, and you shouldn't restore a backup just to go back.

- **Vercel:** open **Deployments**, find the deployment from before the update, open its **⋯** menu and choose **Instant Rollback**. After a rollback, Vercel doesn't put new pushes live until you undo the rollback or promote a deployment.
- **Your repository:** undo the update commit, so your code matches what's running, and push:

```bash
git revert --no-edit HEAD    # if the update is your newest commit
git push origin main
```

- **Another host:** check out your previous commit, then run `npm ci`, `npm run build` and restart. Don't run anything to undo the database.

When the problem is fixed, update again the usual way.

## If the one-click update fails

**Settings → Updates** shows the reason. The common ones:

| Message or problem | What to do |
| --- | --- |
| "GitHub didn't accept the token" | The token expired or was deleted. Make a new one and connect GitHub again in Settings → Updates. |
| "The token can't … in your repository" | Give the token **Actions: Read and write** on your repository, and check that Actions are turned on there. |
| "GitHub can't find … or its Update Workloop workflow" | Check the repository name, and that the token includes that repository. |
| "doesn't have the Update Workloop workflow yet" | Add `.github/workflows/update-workloop.yml` to your repository once, as in [Updating](updating.md#first-time-add-the-action-and-allow-it-to-run). |
| "GitHub refused to start the workflow" | Turn on Actions in your repository, and make sure the workflow file is on the default branch. |
| The action opened a pull request "Update Workloop to vX.Y.Z" | Your code changes conflict with the release. Fix the files it lists in that pull request and merge it, or follow section 3A above. |
| The action finished, but the site still shows the old version | Open the Vercel build log and see [The build failed](#the-build-failed). |

If it still won't run, use [section 3](#3-bring-the-new-release-into-your-copy) on this page. A manual update and the one-click update give the same result, and you can switch between them any time.
