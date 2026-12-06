# Design

The approved visual design is the Claude Design canvas **"Bookwyrm App Design"**. Its source files are in `design/canvas/`, and `design/screenshots/` shows the running app in the approved style.

To see the clickable version, open the canvas link that Ayush shares with you. The canvas opens on the **Website** board, a single page where every screen is connected. The `.dc.html` files need the Claude Design viewer to render; they are kept here as the reference source and for Claude to read.

## Look

Formal and warm, suited to a school. White cards on a warm off-white page, one light-red accent, soft layered shadows and gentle motion. No dark mode, glows or decorative animation.

## Tokens (`web/app/globals.css`)

| Token | Value | Use |
|---|---|---|
| `--page` | `#fbf8f7` | page background |
| `--surface` | `#ffffff` | cards, header, sidebar |
| `--sunken` | `#faf5f4` | table headers, quotes, quiet panels |
| `--line` / `--line-2` | `#f0e6e5` / `#e9dedd` | borders, input borders |
| `--text` / `--muted` / `--faint` | `#1e1b1c` / `#6a6264` / `#857c7e` | text levels |
| `--accent` | `#d1424b` | links, active states, rings (white text on it passes 4.5:1) |
| `--accent-grad` | `#e4555c → #d1424b` | primary buttons |
| `--accent-soft` | `#fdecec` | active menu item, badges, highlights |
| `--rose` | `#b42318` | errors, safety, "Not yet" level |
| `--sky` | `#1d5a9e` | "Proficient" level, "Awaiting approval" |
| `--coral` | `#a15c07` | "Developing" level, warnings |
| Radius | 8 / 10 / 14 / 16 px | badges and inputs / buttons / cards / modals |
| Spacing | 4, 8, 12, 16, 24, 32, 48 px | only these steps |
| Card shadow | `0 1px 2px rgba(40,20,22,.04), 0 16px 36px -22px rgba(40,20,22,.22)` | |

## Type

- **Fraunces** (variable, weight 600) for page titles, section titles, big numbers and grade letters.
- **Plus Jakarta Sans** (variable) for everything else.
- Both are installed from npm (`@fontsource-variable/fraunces`, `@fontsource-variable/plus-jakarta-sans`), so nothing loads from Google at runtime.
- Sizes:
  - Page title: 34 px.
  - Section title: 21 px.
  - Body: 15 px.
  - Labels and table headers: 12–13 px.
  - Reading text: Fraunces at 19–22 px and 1.7 line height. Students can change the size.

## Effects

- Cards that link somewhere lift 3 px with a soft red shadow on hover.
- Primary buttons have the gradient, an inner highlight and a red glow, and rise 1 px on hover.
- Inputs get a red focus ring: `0 0 0 4px rgba(229,72,77,.14)`.
- Pages fade up 8 px on load (0.5 s). The review chat fades new messages in.
- Everything respects `prefers-reduced-motion`.

## Screens on the canvas

Sign in, Teacher overview, Class page (tabs: Assignments, Roster, Gradebook), Gradebook (standalone, with class switcher and six sorts), Teacher grading, Safety alerts, Audit trail, Student home (with join code), Reading (checkpoints and Ready gate), Student review (live chat and timer), Student feedback, and **Website** (all of them combined and connected).

## Accessibility rules

- Text contrast is at least 4.5:1.
- Every control is a real `<button>`, `<a>` or `<input>` with a label.
- Icon-only buttons have an `aria-label`.
- The timer announces at 5:00, 1:00 and 0:30.
- Keyboard focus is always visible.
