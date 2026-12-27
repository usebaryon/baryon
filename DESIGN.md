# BARYON design

The page is lit by the baryon. Dark **chamber** bands are where the agents work (hero, brief, closing panel);
light **paper** bands are where you read and decide (the contract, steps, token). The three quark colours
always mean the same agents, and white is where all three meet: your vault.

Tokens live in `app/globals.css` (`@theme`). Use the names, never raw values.

## Color

| Token | Value | Role |
| --- | --- | --- |
| `void` | #07090C | Chamber: landing hero, marquee, page theme colour |
| `film` | #0E1218 | Dark panels on paper or on the chamber |
| `table` | #EEF1F4 | Paper: light page background |
| `sheet` | #FFFFFF | Cards on paper |
| `graphite` | #14181E | Text on paper, primary button on paper |
| `pencil` | #5F6873 | Secondary text and labels on paper (5:1 on table) |
| `rule` | #DDE2E7 | Hairlines on paper |
| `mist` | #A9B4BD | Secondary text on the chamber |
| `q-r` / `l-r` | #D6345A / #FF3D6C | Researcher (print on paper / light on the chamber) |
| `q-g` / `l-g` | #1E9E6A / #22C47F | Trader; also "can" and price up |
| `ink-r` / `ink-g` | #C42A50 / #14784F | Red and green as text on paper (q-r/q-g are too light for small text) |
| `q-b` / `l-b` | #2F5BD8 / #4D78FF | Saver; also focus rings and selection |

Primary action: white pill on the chamber (`btn-light`), graphite pill on paper (`btn-ink`).
Quark colours are never used for decoration without meaning. At most one `bloom` (soft quark light) per dark panel.

## Typography

- **Funnel Display** (`.display`), weight 560, tracking -0.035em, line height 0.98: headlines only.
  Headlines are two-tone: the statement, then a muted second half (`text-graphite/40`, `text-white/45`).
- **Funnel Sans** (body), 17px / 1.6; `.lede` 18–20.5px for intro paragraphs; `.eyebrow` 13px semibold above headlines.
- **Martian Mono** (`.data`, `.label`): prices, addresses, contract function names. Nowhere else.
- Scale: 13 · 15.5 · 17 · 20 · clamp(32–56) · clamp(38–64) · clamp(44–92) hero.

## Spacing and layout

- Content width 1320px, gutters 20px (phone) / 32px (from `sm`).
- Section rhythm: 96px (phone) / 128px (from `md`) between landing sections.
- Desktop sections use a 12-column split: 5 for the heading column (sticky where the right side is long), 7 for content.

## Shape and depth

- Radius: 999px buttons and chips · 12px inputs · 16px rows inside cards · 22px cards (`--radius-card`) · 32px dark panels (`--radius-panel`) · 40px where paper rises over the chamber.
- Shadows: `--shadow-soft` on cards, `--shadow-lift` for raised states. Cards on paper carry a 6% inner hairline instead of a border.

## Components

- Buttons: `btn` + `btn-ink` | `btn-line` (paper) or `btn-light` | `btn-ghost` (chamber). Arrow `→` in a `.arrow` span nudges on hover.
- Cards: `sheet` (paper), `film` (dark). Rows inside cards are tinted rounded blocks, not ruled lines.
- Header: `tone="dark"` floats over the landing hero; `tone="light"` elsewhere. Nav sits in one pill.

## Motion

- Signature: the pinned hero (`HeroStory`). The quarks bind as the page opens; scrolling brings each agent forward, then all three bind again as the vault.
- Reveals are CSS scroll-driven (`data-reveal`, `data-reveal="scale"`, `data-wipe`): no JavaScript. Browsers without scroll timelines show everything.
- The 3D runs only while visible and pauses in hidden tabs. `prefers-reduced-motion` stills all of it.

## Imagery

No photos or stock illustration. Everything visual is the subject's own: the 3D baryon, bubble-chamber tracks
(`EventFrame`, the dotted step track) and the BARYON mark.
