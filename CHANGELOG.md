# Changelog

All notable changes to Workloop are listed here. Versions follow [Semantic Versioning](https://semver.org/).
Release notes on GitHub are what the in-app update banner shows; a release whose notes contain a "Security" heading (or "[security]" in the title) is shown as a security fix.

## [Unreleased]

### Added
- First-run setup and onboarding: company name and logo, first project (ticket key suggested from the company name), invite links.
- Invite links with roles (member, admin, guest with chosen projects); single use, 7-day expiry, only the hash stored.
- Settings: general, people (roles, deactivate, ownership transfer), teams, security (require two-step sign-in), activity log, media library, notifications, updates, profile and about.
- Switch to stop recording ticket and doc history to save database space (the switch itself is always logged).
- Update banner and the "Update Workloop" GitHub Action; CI workflow.
- Security headers (CSP, HSTS, frame blocking), service worker for offline reading, build-time database migrations.
- "Support Workloop" note (once a day) and "Suggest a feature" form.

## [0.1.0] - 2026-12-22

- Initial development version.
