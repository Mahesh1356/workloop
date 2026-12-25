# Brand logos

Logos of the apps Workloop connects to, used only on the Integrations tab and in setup steps to say which app a
setting is for. Each is shown unchanged (no new colours, no stretching), at a small size, next to the app's name.
Black marks (GitHub, Intercom) switch to white in dark mode, which their guidelines allow.

| File | App | Source | Guidelines |
| --- | --- | --- | --- |
| `claude.svg` | Claude, Claude Code, Claude Desktop | Anthropic's own logo file in the Claude button docs, https://platform.claude.com/docs/en/manage-claude/oauth-apps/buttons | Anthropic publishes rules only for its buttons; the mark is used unchanged to name the app |
| `github.svg` | GitHub | Simple Icons 16.41.0 (CC0 drawing), from https://github.com/logos | https://github.com/logos |
| `bitbucket.svg` | Bitbucket Cloud | Simple Icons 16.41.0 (CC0 drawing), from https://atlassian.design/resources/logo-library, colour #0052CC | https://atlassian.design/foundations/logos and https://www.atlassian.com/legal/trademark |
| `slack.svg` | Slack | gilbarbara/logos (CC0), colours unchanged | https://slack.com/media-kit |
| `discord.svg` | Discord | gilbarbara/logos (CC0), colours unchanged | https://discord.com/branding |
| `intercom.svg` | Intercom | gilbarbara/logos (CC0) | https://www.intercom.com/legal/trademark-usage |
| `resend.svg` | Resend (email provider picker) | Resend's brand kit, `resend-icon-black.svg` (empty margin cropped, mark unchanged), https://resend.com/brand | "Do not alter these files in any way", https://resend.com/brand |
| `mailgun.svg` | Mailgun (email provider picker) | Simple Icons 16.41.0 (CC0 drawing), colour #F06B66 | No public logo rules found (checked 2026-12-25) |
| `postmark.svg` | Postmark (email provider picker) | Postmark's own site, https://postmarkapp.com/images/logo-stamp-simple.svg | No public logo rules found (checked 2026-12-25) |

## Shown without a logo

These companies ask for permission before others use their logos, so Workloop shows a plain icon and the app's name:

- **ChatGPT** (OpenAI): "You need separate permission from OpenAI to use OpenAI or ChatGPT logos", https://openai.com/brand/
- **Microsoft Teams** and **VS Code** (Microsoft): logos need a licence, https://www.microsoft.com/en-us/legal/intellectualproperty/trademarks/usage/general
- **Google Chat** and **Antigravity** (Google): logos need approval, https://about.google/brand-resource-center/
- **Email providers** in Settings → Email: Gmail and Google Workspace (Google), Microsoft 365 (Microsoft), Amazon SES (logos need written permission, https://aws.amazon.com/trademark-guidelines), SendGrid (Twilio allows only its "Powered by Twilio" badge without written permission, https://www.twilio.com/legal/logo-use) and Zoho (logo use needs approval, https://www.zoho.com/branding/visual-guidelines.html) show the plain mail icon.
- **Grok Build** (formerly Cursor, renamed on 30 November 2026): the old Cursor logo no longer names the app, and no rules for the new one were found.

If you get permission, put the file here and add it to `BRAND_FILES` in `src/components/integrations/brand-logo.tsx`.
