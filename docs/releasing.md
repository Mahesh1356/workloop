# Releasing Workloop (maintainers)

Every copy of Workloop checks `Mahesh1356/workloop` for its newest **published, non-draft, non-pre-release** GitHub release. When that release's tag is newer than the copy's `package.json` version, owners and admins see the update banner, with the release notes as "What's new". The copy's own "Update Workloop" action then merges that tag.

## Cut a release

1. Open a pull request that:
   - sets the version in `package.json` and `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`) and the fallback in `src/components/support/version.ts`,
   - moves the changes in `CHANGELOG.md` under `## [X.Y.Z] - date`,
   - adds the release notes as `docs/releases/vX.Y.Z.md`.
2. Merge it into `main` once "All checks passed" is green.
3. On GitHub: **Releases → Draft a new release**.
   - **Choose a tag:** type `vX.Y.Z`, then "Create new tag on publish", target `main`.
   - **Title:** `Workloop X.Y.Z`. Put `[security]` in the title, or a `Security` heading in the notes, only for a security fix: that banner can't be hidden.
   - **Notes:** paste `docs/releases/vX.Y.Z.md`.
   - Leave "Set as a pre-release" unticked (pre-releases are ignored by the update check) and keep "Set as the latest release" ticked.
4. Publish. Copies see it at their next check (within 12 hours), or straight away with **Settings → Updates → Check now**.

The tag must point at a commit on `main` that contains the version bump, so the updated copy reports the new version.

## Rules for releases

- Database migrations only add (tables, nullable columns, indexes). Renames and removals wait at least one release.
- Avoid changing `.github/workflows/`: the built-in token in users' copies can't apply it. If a release must, say so under "Updating" in its notes, pointing to the `WORKLOOP_UPDATE_TOKEN` step in `docs/updating.md`.
