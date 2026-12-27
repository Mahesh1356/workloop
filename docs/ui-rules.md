# UI rules

The rules every screen follows, so pages look like one app. When you build or change a
screen, use these sizes and the shared parts named below instead of picking new values.

The look: near-black, grey and white, light and dark modes. Colour is used only where it
means something (see [Colour](#colour)).

## Shared parts

Use these before writing layout by hand. They already follow every rule below.

| Part | Where | Use it for |
|---|---|---|
| `PageHeader` | `components/common/page.tsx` | The header of a top-level page (My work, Inbox, Projects, Docs, Dashboard) |
| `ViewHeader` | `components/common/page.tsx` | The one-line header of a view inside a project (Board, Backlog, Sprints) |
| `PageBody` | `components/common/page.tsx` | The scrolling content under a header |
| `SectionLabel` | `components/common/page.tsx` | The small uppercase label above a group of cards or rows |
| `SettingsPage` | `components/settings/settings-nav.tsx` | Every settings page, workspace and project |
| `Widget` | `components/dashboard/widgets.tsx` | A card with a title on a dashboard, overview or My work |
| `StatCard` | `components/common/stat-card.tsx` | A number with a label and a coloured icon |
| `AppCard` + side panel | `components/integrations/app-cards.tsx` | Settings cards that open a form in the side panel (no popups) |
| `Badge` | `components/ui/badge.tsx` | Short status words. Variants: `success`, `warning`, `danger`, `info`, `outline` |

## Text

Only these sizes. Weights: `font-medium` for names, labels and buttons; `font-semibold`
for headings; `font-bold` only for big numbers and a doc page's title.

| Class | Size | Use it for |
|---|---|---|
| `text-3xs` | 10px | Only inside tiny things: avatar initials, count bubbles, key hints (16–20px avatars and project icons may go down to 8–9px) |
| `text-2xs` | 11px | Uppercase section labels, badges, chip text, column headers |
| `text-xs` | 12px | Help text under a field, timestamps, meta lines, table secondary text |
| `text-ui` | 13px | List and table rows, menu items, descriptions under a title |
| `text-sm` | 14px | Body text in forms, cards, comments and the editor; card titles |
| `text-[15px]` | 15px | Only the `ViewHeader` title, and text on public forms that clients fill in |
| `text-base` → `md:text-lg` | 16 → 18px | Page titles (`PageHeader`, `SettingsPage`) |
| `text-2xl` and up | 24px+ | Big numbers on stat cards, a doc page's title, sign-in screens |

Headings by level:

- **Page title**: `text-base font-semibold tracking-tight md:text-lg` (in `PageHeader` and `SettingsPage`).
- **Card or panel title**: `text-sm font-semibold`.
- **Section label**: `text-2xs font-semibold tracking-wider text-muted-foreground uppercase` (use `SectionLabel`).
- **Description under any title**: `text-ui text-muted-foreground` (`text-xs` inside a card).

Secondary text is always `text-muted-foreground`, never a lighter grey or opacity.

## Spacing

Use Tailwind's steps `0.5`, `1`, `1.5`, `2`, `2.5`, `3`, `4`, `5`, `6`, `8`, `10` and no others (no `3.5`, `4.5`, `7`, or pixel values). The exception is left or right padding that makes room for an icon inside an input, such as `pl-7`.

| Gap | Step | Use it for |
|---|---|---|
| 2px | `0.5` | Between a title and its description |
| 4px | `1` | Inside a chip or a tight row of icons |
| 6px | `1.5` | Between an icon and its text |
| 8px | `2` | Between buttons and controls in a row |
| 12px | `3` | Between rows or fields in a group, and between small stat tiles |
| 16px | `4` | Between cards, both across a grid and between rows of cards |
| 24px | `6` | Between page sections that each have their own label or heading |

## Padding

| Place | Classes |
|---|---|
| Page sides (every page, header and body) | `px-4 md:px-6` |
| Page body top and bottom | `py-4 md:py-6` |
| Settings page | `px-4 py-6 md:px-6 md:py-8` in a centred column (`max-w-4xl`, or `max-w-6xl` when wide) |
| Card | `p-4 md:p-5` (`Widget` puts the title in the same padding) |
| Compact card (board card, small tile) | `p-3` |
| List or table row | `px-3 py-2` (`px-4` when the row spans a card edge to edge) |
| Side panel (sheet) | `px-4 md:px-6`, sections `py-4` |
| Popover or menu | `p-1` for menus, `p-3` for forms |

Inside a card, content never adds its own side padding again: the card already has it.

## Corners and borders

| Radius | Use it for |
|---|---|
| `rounded-xl` | Cards, panels, widgets, dialogs |
| `rounded-lg` | Tiles inside a card, icon squares, menus, image frames |
| `rounded-md` | Buttons, inputs, chips, list rows that highlight on hover |
| `rounded-full` | Avatars, pills, dots, progress bars |

Cards use `border bg-card shadow-xs`. Separators are `border-b` or `border-t` in the default
border colour. Never stack two borders where a card meets a section.

## Colour

**Black, white and grey first.** Text, borders, buttons, cards and menus are grey scale in
both themes. Colour is added for only two reasons, always from short shared lists in
`lib/shared/tones.ts`. Never add a colour because a screen looks plain.

**Palette (globals.css).** shadcn token rules: every surface colour has a `-foreground`
pair, and components use tokens (`bg-card`, `text-muted-foreground`, `bg-brand`), never raw
hex. Values follow the Kivo look: white surfaces, warm light greys (`#f4f4f3` muted,
`#e8e8e5` borders, `#f6f6f4` board columns), ink primary `#18181b`, one violet brand colour
`--brand` (`#6e5bf0`) for links, badges, focus rings and the first chart series, and soft
green / amber / red / blue for meaning. The left menu stays dark ink. Status colours: to do
grey, in progress amber, in review violet, done green. Picker colours for statuses, types,
priorities and labels use the same hex values (`projects/constants.ts`).

### 1. Meaning: `TONE`

The same meaning always has the same colour, everywhere.

| Tone | Means | Text and icons | Soft fill (chips, notices) | Solid (dots, bars) |
|---|---|---|---|---|
| `success` (green) | Done, saved, connected, on track, went up when up is good | `text-success` | `Badge variant="success"` | `bg-success` |
| `warning` (amber) | Needs care soon: due today, at risk, draft, waiting, carried over | `text-warning` | `Badge variant="warning"` | `bg-warning` |
| `danger` (red) | Wrong or late: error, overdue, blocked, failed, reopened | `text-destructive` | `Badge variant="danger"` | `bg-destructive` |
| `info` (blue) | Worth noticing, not good or bad: active now, new, a tip | `text-info` | `Badge variant="info"` | `bg-info` |
| `neutral` (grey) | No meaning: the default | `text-muted-foreground` | `bg-muted` | `bg-muted-foreground/40` |

- Stat cards (`StatCard tone={TONE.x}`) get a tone only when the number means something:
  Blocked and Overdue are `danger`, Done is `success`, Due today is `warning`. Counts like
  Open, Total or Comments are `neutral`.
  A danger or warning card turns grey when its number is 0, so colour only shows when there is something to look at.
- Use the text classes for coloured words (they're readable on page and card); the `--tone-*`
  values are only for `tint` fills, dots and bars.

### 2. Telling equals apart: `ACCENT`

Four muted accents (`blue`, `violet`, `teal`, `pink`) mark things that are equals and only
need to look different: ticket sections, file kinds, question kinds, AI app kinds. They never
mean good or bad, so never use green, amber or red for this. When there are more kinds than
accents, group them (text questions are blue, choice questions violet) or leave the extra grey.

### Their own scales

- Status and priority: `text-status-done`, `bg-priority-urgent` and so on.
- Chart series: `--chart-1` to `--chart-5`. Finished work is `var(--status-done)`.
- Progress bars pick their colour with `progressColor()` in `lib/shared/progress-tone.ts`.
- People's avatars have a soft colour from their id, so the same person looks the same everywhere.
- Stars (starred projects, doc spaces and forms) are gold: `text-star` with `fill-current`.

### Never

- Tailwind's own colours (`text-emerald-600`, `bg-amber-500/10`) or one-off `oklch(...)` values
  in components. They don't switch with dark mode and drift from the rest of the app. Brand
  logos and the pink Sponsor heart are the only exceptions.
- Colour as the only signal: pair it with an icon or a word ("Overdue", a ✓).
- "Connected" is a green dot plus `text-success`. A connected card shows a **Manage** button.

## Loading and motion

- Pages switch at once and show a shimmer shaped like the page while data loads (`components/app/skeletons.tsx`).
- A refetch dims the old content and shows a small dot (`PendingDot`); it never blanks the page.
- Movement respects "reduce motion": shimmers stand still and nothing slides.

## Phones

- Every page works from 360px wide. Actions drop under the title (`PageHeader` does this).
- Tap targets are at least 32px tall (`h-8`); toolbar buttons may be `h-7` on desktop only.
- Tables scroll sideways inside their card, never the whole page.
