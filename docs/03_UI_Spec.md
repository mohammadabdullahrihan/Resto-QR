# 03 — UI Specification (design system)

> Status: **LOCKED for MVP**; visual refresh of 2026-12-21 (D33) applied: richer tokens, shadows, radii and primitives, behaviour unchanged. Tokens are the only allowed source of colour/spacing/type. No raw hex, no arbitrary pixel values in components (`bg-[#abc]`, `p-[13px]` are lint-level violations).

> **D37 (2026-12-25): flat, quiet UI. This block overrides any older line below that says otherwise** (the owner found the D33 look generic, "AI-made"):
> - **No gradients, no glow, no resting shadows.** `--brand-from/to` and `--brand-from-hover/to-hover` are now the same single colour (`primary` / `primary-hover`); `bg-gradient-*` utilities render flat; `--elevation-sm|md|raised|glow` are `none`. Only `--elevation-lg` stays, for what floats (dialogs, sheets, menus, the FAB). Surfaces are separated by a 1px `border-soft` and a tone step. The only gradient left is the loading skeleton shimmer.
> - **Ground** is `--bg #f8f7f5` (near-neutral); `--bg-glow` equals `--bg` (kept so nothing breaks). `theme-color` and the PWA `background_color` match.
> - **Icons are bare outline icons** (`IconTile` has no tinted square; only success/warning/danger/info glyphs take a colour). **KPIs are a label over a number**, no icon, no sparkline; `StatCard` is a flat card; dashboards group KPIs in one container divided by 1px rules and lead with the screen's one question.
> - **Active nav** = neutral `surface-2` pill, no coloured bar. **Switch on** = brand fill with a check in the thumb (was ink fill until D46). **Tables** = rows split by 1px rules, no zebra, a tinted `surface-2` header band (D46), a warm `brand-soft` row hover, right-aligned tabular figures.
> - Brand orange is for the one main action, prices and the data that matters (e.g. today's bar), not for chrome.
> - Rows of identical icon-topped cards are not used on the marketing page or dashboards.
> - **Hero cards (D41, replaces the D38 3D scene):** the owner rejected the 3D hero objects (burger, pizza, donut, bell) as poor. The home hero is three soft phone-sized cards (`features/marketing/HeroPhones.jsx`: the guest's menu, the kitchen ticket, the cashier's bill; a white ring, a soft panel, a wide soft shadow `elevate-lg`) with round, tilted photos of real dishes (CC0, `public/brand/dishes`) half outside their cards, after the owner's Foodpanda reference. It is flat tones from the tokens, no 3D, no gradient. Motion (Framer Motion, D40): the cards rise in one after another, lift on hover, the photos drift slowly; static under reduced motion. Decorative (`aria-hidden`), the text beside it says the same. The six empty-state objects in `ui/Illustration.jsx` (plate, receipt, bell, chart, search, table) keep their light extruded look and 3 px CSS float. The customer app has no hero cards (first-load budget).

> Stack: Tailwind CSS **4.3.5** (CSS-first `@theme`), React 19. Tokens live in `restoqr-frontend/src/index.css`.
> Contrast figures below are **computed WCAG 2.x ratios**, not estimates. Normal text needs ≥ 4.5, large text (≥ 24 px, or ≥ 18.66 px bold) and UI boundaries/icons need ≥ 3.

---

## 1. Principles

1. **Bangla first.** Layouts are designed around Bengali text (taller line-height, longer strings than English). English is the optional alternate; never design with English strings only.
2. **Three environments, three densities.** *Customer* = phone, thumb-reach, relaxed. *Waiter/Cashier/Admin* = tablet/desktop, dense but ≥ 44 px targets. *KDS* = the kitchen board on a tablet, laptop or wall screen: clear type, ≥ 48 px targets, and it follows the user's light/dark choice like every other staff screen (D39).
3. **Speed over decoration.** Text renders before images; no layout shift (reserve image aspect ratio); no animation longer than 200 ms except the new-order highlight.
4. **Status is never colour alone.** Every status has colour **+ label** (and icon where space allows).
5. **Tokens, not values.** Semantic tokens (`--color-surface`) in components; raw palette (`--color-brand-700`) only inside the token layer.

---

## 2. Colour tokens

### 2.1 Raw palette (never referenced from components)

**Brand (orange)**
| Token | Hex |
|---|---|
| `brand-50` | `#fff7ed` |
| `brand-100` | `#ffedd5` |
| `brand-200` | `#fed7aa` |
| `brand-300` | `#fdba74` |
| `brand-400` | `#fb923c` |
| `brand-500` | `#f97316` |
| `brand-600` | `#ea580c` |
| `brand-700` | `#c2410c` |
| `brand-800` | `#9a3412` |
| `brand-900` | `#7c2d12` |

**Neutral (warm stone)** — `stone-50 #fafaf9`, `100 #f5f5f4`, `200 #e7e5e4`, `300 #d6d3d1`, `400 #a8a29e`, `500 #78716c`, `600 #57534e`, `700 #44403c`, `800 #292524`, `900 #1c1917`, `950 #0c0a09`.
**Ground** `#f8f7f5` (light app background, near-neutral, D37). **White** `#ffffff` (cards).

**Semantic ramps**
| Role | 50 | 100 | 400 | 500 | 600 | 700 | 800 |
|---|---|---|---|---|---|---|---|
| success | `#f0fdf4` | `#dcfce7` | `#4ade80` | `#22c55e` | `#16a34a` | `#15803d` | `#166534` |
| warning | `#fffbeb` | `#fef3c7` | `#fbbf24` | `#f59e0b` | `#d97706` | `#b45309` | `#92400e` |
| danger | `#fef2f2` | `#fee2e2` | `#f87171` | `#ef4444` | `#dc2626` | `#b91c1c` | `#991b1b` |
| info | `#eff6ff` | `#dbeafe` | `#60a5fa` | `#3b82f6` | `#2563eb` | `#1d4ed8` | `#1e40af` |

### 2.2 Semantic tokens (what components use)

| Token | Light | Dark | Notes |
|---|---|---|---|
| `--color-bg` | `#f8f7f5` (neutral ground, D37) | `#1c1917` | page background |
| `--color-bg-glow` | `#ffeedd` | `#2a1b12` | top of the page: the body paints a 32 rem gradient from this to `bg` (staff roots must **not** set `bg-bg`, or the glow is hidden) |
| `--color-surface` | `#ffffff` | `#292524` | cards, sheets, header |
| `--color-surface-2` | `#f5f5f4` | `#332f2d` | inset areas, table zebra, skeleton, hover |
| `--color-border` | `#d6d3d1` | `#44403c` | decorative dividers (1.44 / 1.7 — **not** for input edges) |
| `--color-border-soft` | `#ece5de` | `#3a3532` | hairline around cards, table rows, sheet footers (decorative, ~1.2 on white) |
| `--color-border-strong` | `#78716c` | `#a8a29e` | **input/checkbox/segmented edges** (4.8 on white; ≥ 3 required) |
| `--color-text` | `#1c1917` | `#fafaf9` | 16.86 / 16.74 |
| `--color-text-2` | `#57534e` | `#d6d3d1` | 7.35 / 11.74 |
| `--color-text-3` | `#6f6862` | `#a8a29e` | captions/placeholders: 5.28 on paper, 5.48 on white, 5.02 on surface-2, 4.83 on the glow, 4.93 on brand-soft / 6.9 on dark (was `#78716c`, darkened in D33 so it also holds on the glow) |
| `--color-primary` | `#c2410c` (brand-700) | `#fb923c` (brand-400) | filled buttons, links |
| `--color-primary-hover` | `#9a3412` (brand-800) | `#fdba74` (brand-300) | |
| `--color-primary-text` | `#ffffff` | `#1c1917` | text **on** primary and on every gradient stop: 5.18 / 7.73 |
| `--color-brand-soft` | `#fff1e0` | `#3a2113` | soft brand surface: highlights, active nav, tinted cards, hover rows. Text: `text`, `text-2`, `text-3`, `brand-soft-fg`, `primary` (4.66) |
| `--color-brand-soft-2` | `#ffe2c4` | `#4e2a14` | stronger tint: icon tiles, gradient end of tinted cards. Text: `text`, `text-2`, `brand-soft-fg` only (no `text-3`, no `primary`) |
| `--color-brand-soft-fg` | `#9a3412` | `#fdba74` | text/icon on the soft tints: 6.58 / 5.89 light, 8.85 / 7.48 dark |
| `--color-brand-edge` | `#fdba74` | `#9a3412` | decorative edge of soft buttons and hovered interactive cards (never carries text) |
| `--brand-from` / `--brand-to` | `#c2410c` / `#a8230c` | `#fdba74` / `#fb923c` | primary gradient stops (135 deg). White on both: 5.18 / 7.21; dark text on both: 10.37 / 7.73 |
| `--brand-from-hover` / `--brand-to-hover` | `#9a3412` / `#7f1d0a` | `#fed7aa` / `#fdba74` | hover gradient of primary buttons (7.31 / 10.08; dark 12.92 / 10.37) |
| `--color-skeleton` / `--skeleton-hi` | `#efe8e1` / `#fbf8f5` | `#3a3532` / `#4a4440` | skeleton block and its shimmer highlight (decorative) |
| `--color-focus` | `#c2410c` | `#fb923c` | 2 px ring + 2 px offset |
| `--color-success` / `-bg` | `#15803d` / `#dcfce7` | `#4ade80` / `#052e16` | text 5.02 on white |
| `--color-warning` / `-bg` | `#b45309` / `#fef3c7` | `#fbbf24` / `#451a03` | |
| `--color-danger` / `-bg` | `#b91c1c` / `#fee2e2` | `#f87171` / `#450a0a` | 6.47 on white |
| `--color-info` / `-bg` | `#1d4ed8` / `#dbeafe` | `#60a5fa` / `#172554` | 6.7 on white |
| `--color-overlay` | `rgb(28 25 23 / 0.5)` | `rgb(0 0 0 / 0.6)` | modal scrim |

> ⚠️ **Rule: `text-3` is allowed on `bg`, `bg-glow`, `surface`, `surface-2` and `brand-soft`, but not on `brand-soft-2` (4.4, fails) or on any status/tone fill.** Use `text-2` there. `check:contrast` verifies every allowed combination in light and dark.

> ⚠️ **Rule: never put white text on `brand-600` (`#ea580c`) or lighter — 3.56:1 fails AA.** Filled primary = `brand-700` (5.18). The week-1 login button currently uses `bg-brand-600 text-white` → fix is task P3-01 in `06_Plan.md`. `brand-500/600` are allowed only for large graphics, icons ≥ 24 px, focus accents and fills **without** text.

### 2.3 Order-status chips (label **and** colour)

| Status | Bangla label | Light (fg / bg) | Dark (fg / bg) | Min ratio |
|---|---|---|---|---|
| `placed` | যাচাইয়ের অপেক্ষায় | `#92400e` / `#fef3c7` | `#fcd34d` / `#451a03` | 6.37 |
| `confirmed` | কনফার্মড | `#1d4ed8` / `#dbeafe` | `#93c5fd` / `#172554` | 5.49 |
| `preparing` | রান্নায় | `#6d28d9` / `#ede9fe` | `#c4b5fd` / `#2e1065` | 5.98 |
| `ready` | প্রস্তুত | `#166534` / `#dcfce7` | `#86efac` / `#052e16` | 6.49 |
| `served` | পরিবেশিত | `#44403c` / `#e7e5e4` | `#d6d3d1` / `#292524` | 8.18 |
| `paid` | পরিশোধিত | `#115e59` / `#ccfbf1` | `#5eead4` / `#042f2e` | 6.73 |
| `rejected` | বাতিল (রিজেক্ট) | `#991b1b` / `#fee2e2` | `#fca5a5` / `#450a0a` | 6.8 |
| `cancelled` | বাতিল | `#57534e` / `#f5f5f4` | `#a8a29e` / `#1c1917` | 6.93 |

### 2.4 KDS timer colours (legacy dark board tokens; the kitchen board itself now uses the theme tokens, D39)
`ok #4ade80` (< 8 min, 11.34) · `warn #fbbf24` (8–15, 11.83) · `late #f87171` (> 15, 7.14). Colour is paired with the numeric `mm:ss`, and `late` also adds a ⚠ icon + pulsing border (respecting `prefers-reduced-motion`).
**D39:** the kitchen board no longer uses the `kds-*`, `on-board` or `timer-*` tokens: a ticket's timer is `text-success` (ok) / `text-warning` (may be late, dashed 2 px edge) / `text-danger` (late, solid 2 px edge), so it reads in light and dark; a ready ticket never counts as late. The tokens below stay for the home-page product preview (always dark) and are still contrast-checked. Board tokens added in D33 (dark only; also verified by `check:contrast`): `--kds-glow #1f1410` (the board paints a 24 rem gradient from this to `kds-board` at the top), `--kds-ticket-2 #332f2d` (ticket header strip / inset), `--kds-edge #44403c` (ticket hairline). `on-board` and the three timer colours hold >= 4.5 on `kds-board`, `kds-glow`, `kds-ticket` and `kds-ticket-2`.

### 2.5 Payment wallet themes (D68)
The subscription payment panel (A10) wears the colours of the wallet the owner picks. **These values are approximations of the two brands' colours, not taken from or verified against their official guidelines; the owner may adjust them** (change the token values, keep the pairs below passing `npm run check:contrast`). Components use only the tokens (`bg-bkash text-bkash-fg`, `bg-bkash-soft`, `text-bkash-ink`, `border-bkash`, the same for `nagad`, and `bg-logo-plate`), never hex and never `dark:`.

| Token | Role | Light | Dark |
|---|---|---|---|
| `bkash` / `bkash-fg` | fill (band, pay button, check, edge) / text on it | `#d6126a` / `#ffffff` (5.06) | `#d6126a` / `#ffffff` (5.06) |
| `bkash-soft` / `bkash-ink` | pale wash (selected card, number block) / text on the wash and on a card | `#fde8f2` / `#b30f5a` (5.75; on surface 6.70) | `#3a1126` / `#ff5fa6` (5.78; on surface 6.32) |
| `nagad` / `nagad-fg` | same roles | `#d91a21` / `#ffffff` (5.10) | `#d91a21` / `#ffffff` (5.10) |
| `nagad-soft` / `nagad-ink` | same roles | `#fff0dc` / `#b5151b` (6.07; on surface 6.80) | `#3a1c0c` / `#ff8a4c` (6.65; on surface 7.64) |
| `logo-plate` | the plate behind a full-colour logo | `#ffffff` | `#ffffff` |

The fill stays the same in both themes because the white bKash logo is only legible on it. As a UI edge (selected ring, panel border) the fill is 5.06 / 5.10 on the light card and 3.53 / 3.50 on the dark card (>= 3, 1.4.11); `bkash-ink` / `nagad-ink` carry all text. The pairs are in `scripts/check-contrast.mjs`.

**Logos (`components/PayBrandMark.jsx`, files in `public/brand/pay/`).** The real bKash and Nagad logos are used, only to show which payment method a screen means; they are the brands' registered trademarks and are never recoloured, restyled or animated. `bkash.webp` is the white-on-transparent version, so it sits on the bKash fill (on the band directly, elsewhere on a bKash-filled plate); `nagad.webp` is full colour, so it always sits on a `logo-plate` tile with a hairline ring. Fixed boxes (`sm` 80x32, `md` 112x48, `lg` 144x56) so nothing shifts; real `width`/`height`; `alt` = the wallet's name (empty on repeated small marks whose row already says it); if the picture fails to load the name is shown in the same box. Sources and terms: `public/brand/pay/README.txt`.

**The panel.** Amount header (title, amount large, struck regular price while an offer runs) -> two radio cards (logo, name, one-line hint, round radio mark; a 2 px ring in the wallet colour slides to the chosen card) -> the themed panel: a solid band in the wallet colour (logo, "বিকাশে পাঠান", the amount to send), a three-step guide (large numerals in `*-ink`), the pay number at 36 px on the wash with a copy button, the TrxID and sender fields, the honesty line with the lock picture and the pay button in the wallet colour (`Button variant="bkash|nagad"`). Same layout for both wallets; only colour and copy change (colour transition 300 ms, words fade, nothing travels, so reduced motion needs no special case).

---

## 3. Theme rules (light / dark)

- Implementation: `:root` defines **light** tokens; `[data-theme="dark"]` overrides. Theme is chosen by: stored user pref (`localStorage.theme` = `light|dark|system`) → else `prefers-color-scheme`. Set the attribute **before first paint** (inline script in `index.html`) to avoid flash.
- **Per-surface defaults:** Customer = **light until the guest chooses** (D106: a guest whose phone was in dark mode got a black menu; a saved choice still wins). Waiter/Cashier/Admin = follows system. **KDS follows the user's choice too** (D39: it was forced dark before; the owner found that jarring and too large).
- Tailwind v4: map tokens in `@theme { --color-bg: var(--bg); … }` or declare semantic tokens in `:root`/`[data-theme=dark]` and expose via `@theme inline`. Components use `bg-bg`, `bg-surface`, `text-text`, `text-text-2`, `border-border`, `bg-primary text-primary-text` — **never** `dark:` variants for colour (tokens already switch).
- Elevation: light mode uses the layered warm shadows of §5; dark mode redefines the same `--elevation-*` tokens as black shadows plus a 1 px top highlight (`inset 0 1px 0 rgb(255 255 255 / .04)`), so depth also comes from lighter surfaces and hairlines. Components never branch on the theme: `shadow-md` reads the token.
- Images: no filter in dark mode. Logo has light and dark variants (`logo.url` + optional `logoDark.url`; fallback: render on a white pill).
- `color-scheme: light dark` on `<html>` so native controls/scrollbars follow.
- `<meta name="theme-color">` updates with the theme (`#ea580c` light shell kept for PWA manifest; runtime meta = `--color-bg`).

---

## 4. Typography

**Family:** `Noto Sans Bengali` (self-hosted via `@fontsource/noto-sans-bengali` 5.3.1, weights 400/500/700; already wired) with fallback stack `ui-sans-serif, system-ui, sans-serif`. It also carries Latin glyphs, so one family serves both languages. **No external font CDN** (offline PWA + privacy).
**Numerals:** use **Western digits (0–9)** for prices, order numbers and timers on all screens (unambiguous for cashiers and the kitchen); Bengali digits only inside translated prose strings. Currency prefix `৳` (U+09F3), no space: **`৳120`**. Thousand separators: none under 1,000, comma from 1,000 up (`৳999`, `৳1,500`, `৳12,500`; D81, it matches how the public site writes prices).
**Bengali typesetting rule:** `line-height` ≥ **1.6** for body (matras/conjuncts clip at tighter values); never `letter-spacing` on Bengali; `text-transform: uppercase` is forbidden on Bengali strings.

| Token | Size / line-height | Weight | Use |
|---|---|---|---|
| `text-caption` | 12 / 20 | 400 | meta, timestamps (never below 12) |
| `text-sm` | 14 / 24 | 400, 500 | secondary, table cells |
| `text-base` | 16 / 28 | 400 | body (**min for form inputs → prevents iOS zoom**) |
| `text-lg` | 18 / 28 | 500 | list titles, buttons (lg) |
| `text-xl` | 20 / 32 | 700 | card/section headings |
| `text-2xl` | 24 / 36 | 700 | page titles |
| `text-3xl` | 30 / 42 | 700 | brand/hero, big status (customer tracking) |
| `text-4xl` | 36 / 48 | 700 | public home hero headline only (from `md`; phones use `text-3xl`) |
| `text-display` | 72 / 72 (from `md`: `text-display-lg` 208 / 208) | 700 | the public footer's oversized "RestoQR" name only (decorative, `aria-hidden`, 20% opacity of `primary-text`) |
| `text-kds` | 28 / 40 (item lines), 40 / 52 (order no./timer) | 700 | No longer used by the kitchen board (D39: it uses `text-2xl` order no., `text-xl` item lines and timer); kept only for the home-page product preview |

Weights allowed: 400, 500, 700 only.

**Type roles** (utilities in `index.css`; no uppercase, no tracking): `type-display` 30/42 (36/48 from `md`) 700 · `type-title` 24/36 700 (page title) · `type-heading` 20/32 700 (section / card heading) · `type-subheading` 18/28 500 · `type-label` 14/24 500 (form labels) · `type-meta` 14/24 `text-2` · `type-caption` 12/20 `text-3` (only on `bg`/`surface`) · `type-stat` 30/40 700 tabular · `type-stat-lg` 36/48 700 tabular. Prefer them over loose `text-xl font-bold` pairs.

---

## 5. Spacing, layout, shape

- **Base unit 4 px.** Allowed spacing scale (Tailwind steps): `0, 1(4), 2(8), 3(12), 4(16), 5(20), 6(24), 8(32), 10(40), 12(48), 16(64)`. Gaps between sibling cards: 12 (phone) / 16 (tablet+). Page padding: 16 phone, 24 tablet, 32 desktop. Max content width: customer 480 px centered; staff panels fluid; admin forms 720 px.
- **Public home (§ H1 in 02):** content width `w-site` = 72 rem; sections breathe at `py-12` (phone) / `py-16` (`md`+) and alternate `bg` / `surface-2` (never `text-3` on `surface-2`); the hero preview uses the real component styling (customer card, KDS ticket on `kds-board`, bill rows) and is `aria-hidden` because the adjacent text says the same; no photography or stock illustration (§6 stands), icons only from lucide. Primary button stays `bg-primary text-primary-text`.
- **Touch targets:** customer ≥ 44×44 px; staff tablet ≥ **48×48**; KDS ≥ 48 px high (D39); min 8 px between adjacent targets.
- **Breakpoints (Tailwind defaults):** `sm 640`, `md 768` (tablet), `lg 1024`, `xl 1280`. Customer is designed at **360 px width first**; waiter at 768–1024 landscape; KDS: one column on phone and tablet portrait, three columns from `lg` 1024, board width capped at `max-w-7xl`.
- **Radius:** `sm 6` (inline code, tiny chips) · `md 8` (small controls) · `lg 12` (inputs, md buttons, tabs, steppers) · `xl 16` (lg/kds buttons, banners, icon tiles, nav pills) · `2xl 20` (cards, tables, toasts, large icon tiles) · `3xl 28` (sheets and dialogs) · `full` (chips, badges, avatars, switches).
- **Borders:** cards, rows and footers use the hairline `border-soft`; `border` for dividers that must read; input/checkbox/switch edges stay `border-strong` (3:1). Secondary buttons use `border` plus `shadow-sm` (their label identifies them).
- **Shadows** (tokens `--elevation-*`, utilities `shadow-sm|md|lg|raised|glow` and `elevate-sm|md|lg|raised`; warm brown `rgb(60 28 8)` in light, black in dark):
  | Name | Light value | Use |
  |---|---|---|
  | `sm` | `0 1px 2px rgb(60 28 8 / .06), 0 1px 3px rgb(60 28 8 / .04)` | cards, inputs, secondary buttons, banners |
  | `md` | `0 2px 4px rgb(60 28 8 / .04), 0 8px 20px -4px rgb(60 28 8 / .10)` | `raised` cards, popovers, FAB |
  | `lg` | `0 4px 8px rgb(60 28 8 / .04), 0 24px 48px -12px rgb(60 28 8 / .22)` | sheets, dialogs, toasts |
  | `raised` | `0 4px 6px -2px rgb(60 28 8 / .06), 0 14px 28px -8px rgb(60 28 8 / .16)` | hover on interactive cards |
  | `glow` | `0 6px 16px -4px rgb(194 65 12 / .45), inset 0 1px 0 rgb(255 255 255 / .18)` | under primary gradient fills (the only coloured shadow) |

  Dark values: `sm 0 1px 2px rgb(0 0 0 / .4)`, `md 0 6px 16px -4px rgb(0 0 0 / .5)`, `lg 0 24px 48px -12px rgb(0 0 0 / .7)`, `raised 0 10px 24px -8px rgb(0 0 0 / .6)`, `glow 0 6px 16px -6px rgb(251 146 60 / .4)`, each plus a 1 px inner top highlight. Print: all `none`.
- **Rhythm:** page padding 16 / 24 / 32 (`p-4 md:p-6 lg:p-8`); 24 px under a page header; 12 px between cards on phones, 16 px from `md`; card padding 16 (`padding="lg"` 20 / 24 for hero panels); 8 px between chips and inline buttons.
- **Page background:** warm paper + a glow at the top (`bg-glow` fading into `bg` over 32 rem, painted by `body`). Gradients available as utilities: `bg-gradient-brand` (+ `-hover`; pair with `text-primary-text`) and `bg-gradient-soft` (pair with `text-text`/`brand-soft-fg`).
- **Safe areas:** sticky bottom bars add `padding-bottom: env(safe-area-inset-bottom)`; viewport meta already `viewport-fit=cover`.
- **Z-index scale:** `header 20 · sticky-bar 30 · dropdown 40 · modal-scrim 50 · modal 60 · toast 70`.
- **Motion (D40):** on the public, staff, admin and super screens motion is done with **framer-motion** through `src/components/motion/` (one `MotionRoot`, shared `presets.js` springs and durations, `Reveal`/`Stagger`/`StaggerItem`, `PageTransition`, `AnimatedNumber`, `layout`/`layoutId` for things that move between places, `AnimatePresence` for things that leave). Rules: transform and opacity only; things travel at most ~14 px; a click answers within 100 ms (press scale); lists enter staggered ~50 ms apart, once; a number that changes counts to the new value; `reducedMotion="user"` drops travel and scale and keeps fades; nothing may hide content that has not arrived (content never waits for an animation). **Scroll-linked motion on the public site (D91):** `ScrollReveal` (cards settle as they enter, undone on scroll back), `ScrollDepth` (the hero eases back as it leaves), `ProgressFill`/`ProgressNode` (a track drawn by the scroll), `Parallax` for photographs only (half the distance on phones); endless floats stop when off screen. The **customer** screens stay on the CSS classes below (their first load is budgeted at 150 kB). CSS rules below still apply to everything else. Original rule: durations `fast 100ms`, `base 150ms` (the default `transition-ui`: colour, edge, shadow, 1 px nudge), `slow 240ms` (sheets); easing `cubic-bezier(.2,0,0,1)`. Movement (card lift `-1px`, sheet/dialog/toast entrance, skeleton shimmer) exists only under `prefers-reduced-motion: no-preference`; with reduced motion things change colour/shadow only. Classes: `animate-fade-in|sheet-in|pop-in|toast-in|shimmer`. New-order highlight = 1.2 s background fade, no movement.

---

## 6. Iconography & imagery
- Icon set: **lucide-react** (add to TRD when first used), 20 px default (staff), 24 px (customer/KDS), stroke 1.75, `currentColor`. Icons never carry meaning alone (pair with text) except universally known (close, plus, minus, trash with aria-label).
- Menu images: delivered via Cloudinary transforms in `04_TRD.md §6`; always render inside a fixed-aspect box (`aspect-[4/3]`) with a `bg-surface-2` placeholder → no layout shift; `loading="lazy"` (except first 4), `decoding="async"`, `alt` = item name.
- **3D icons (D48):** the big, meaningful icon places use a 3D picture from `public/brand/3d/*.webp` (192 px, trimmed WebP) through `Icon3D` (`name`, `size` token `sm`..`hero`, decorative `aria-hidden`): the admin sidebar and the staff app switcher, the dashboard KPI cards (`Kpi art=`) and quick links, the public site's role badges and feature rows, the legal pages' heading, and every empty state (`Illustration` = one 3D icon on a soft brand circle with a ground shadow, floating a few pixels). Source: Microsoft Fluent Emoji 3D only (MIT; the four earlier 3dicons pictures were replaced in D56); the licence texts and the list of which file comes from which library are in `public/brand/3d/LICENSES.txt`, and the MIT notice must stay with the files. Cold-toned ones (report, card, shield, search) were hue-shifted to orange to match the theme. Small functional glyphs (chevrons, close, plus, check, arrows, the buttons' icons) stay lucide outline icons: a 3D picture is too busy at 16-20 px. The customer app uses 3D pictures only through `Illustration` (an `<img>`, so no JS cost).
- No other stock illustration or photography. Empty states without a fitting 3D icon use a 32 px lucide icon in a soft brand disc.

---

## 7. Core components & states

Every interactive component implements **all** listed states. Disabled = `opacity .5` is **not** enough on its own; also `cursor-not-allowed` and (where meaning matters) a tooltip/helper text.

### 7.1 Button
Variants (CSS classes `ui-btn-*`): **primary** (brand gradient `brand-from → brand-to` + `shadow-glow`, `text-primary-text`), **secondary** (`bg-surface`, `border`, `shadow-sm`, `text-text`), **soft** (`bg-brand-soft`, `brand-edge` border, `brand-soft-fg`), **ghost** (`text-2`, hover `bg-surface-2`), **danger** (`bg-danger text-danger-contrast`: light `#b91c1c` + white; dark `#f87171` + `#1c1917`). Sizes: `md` h-11 (44; 48 in staff) px-4 `rounded-lg` · `lg` h-12 (48) px-5 text-lg `rounded-xl` · `kds` h-16 px-6 `rounded-xl`.
| State | Spec |
|---|---|
| default | as variant |
| hover | primary → darker gradient; secondary → `surface-2` + `border-strong`; soft → `brand-soft-2`; ghost → `surface-2`; danger → 90 % |
| active | `translate-y-px` (never while disabled/loading), hover colour |
| focus-visible | 2 px `--color-focus` ring, 2 px offset (never removed) |
| disabled | opacity .5, no hover, no shadow, `aria-disabled` |
| loading | label stays (width locked), leading spinner 16 px, `aria-busy`, click ignored |
Icon-only buttons need `aria-label`. Destructive actions never use primary.

### 7.2 Text input / textarea / select
Height 44 (staff 48), radius `lg`, border `border-strong` (hover `text-2`), `shadow-sm`, bg `surface`, text `text`, placeholder `text-3`. Label always visible above (no placeholder-as-label). Helper text `text-sm text-2`.
| State | Spec |
|---|---|
| focus | border `primary` + 4 px ring `focus` at 20 % opacity (the global 2 px focus outline is unaffected) |
| error | border `danger`, message below with icon, `aria-invalid`, `aria-describedby` |
| disabled | `surface-2` bg, `text-3` |
| read-only | no border, plain text |
Numeric fields: `inputMode="numeric"`, `pattern`. PIN input: masked dots, `autocomplete="one-time-code"` off, big keypad on KDS/cashier modal.

### 7.3 Card / list row
`Card` variants (CSS `surface-*`, radius `2xl`, hairline `border-soft`): `default` (shadow-sm) · `flat` (no shadow) · `raised` (shadow-md) · `tinted` (brand-soft wash) · `interactive` (or the `interactive` prop): hover = `brand-edge` border + `shadow-raised` + 1 px lift (motion allowed), press = flat; the whole card is the hit area (a real `<a>`/`<button>`), focus ring as everywhere. `selected`: 2 px `primary` ring on `brand-soft`. `padding`: `md` 16 (default) · `lg` 20/24 · `none`.

### 7.4 Status chip — see §2.3. `text-sm`, `radius full`, px-3 py-1, with 8 px leading dot **and** label, on its soft `-bg` fill with a 1 px inset ring of the text colour at 15 %. `Badge` (tones brand/success/warning/danger/info/violet/teal/neutral) is the same pill for counts and short facts.

### 7.5 Tabs / segmented control
`role=tablist` on a `surface-2` track (radius `xl`); selected = `surface` bg + shadow-sm + `text` (`lg`); unselected = `text-2`. Count badges use the brand gradient. Min height 44. Arrow-key navigation.

### 7.6 Quantity stepper
`− n +` in one rounded pill (`surface-2`, hairline edge) with round 44×44 buttons (the minus on `surface`, the plus filled with the primary colour), `n` is `tabular-nums`, announces value via `aria-live=polite`. `−` at 1 on a cart line → becomes trash (remove) with 5 s undo toast. Max 20.

### 7.7 Bottom sheet / modal
Scrim `--color-overlay` + `backdrop-blur-sm`, fades in; sheet `surface`, `radius 3xl` (top; dialog all corners), hairline border, `shadow-lg`, slides up / pops in (motion allowed only), drag handle (customer sheet), footer separated by `border-soft`, focus trapped, `Esc`/scrim closes unless a form is dirty (then confirm). Max-height 90 dvh, internal scroll. Modals announce via `role=dialog aria-modal aria-labelledby`.

### 7.8 Toast
Bottom-center (phone, lifted 6 rem so it never covers the customer's cart bar or the waiter's bottom bars; D46) / top-right (desktop), 4 s (errors 6 s, actions with Undo 5 s), `role=status` (errors `role=alert`), max 3 stacked. Never the only place an error appears for form failures.

### 7.9 Banner (inline)
`info|warning|danger|success` → `-bg` fill, a faint tone border, `radius 2xl`, the icon in a round `surface` tile with `shadow-sm`, text. (The 4 px left border went in D46.) Used for offline, sold-out, ordersDisabled, socket-down.

### 7.10 Badge (connectivity) — `OfflineBadge` ✔B; `warning` styling; text from `offline.*`.

### 7.11 Skeleton — `skeleton` blocks (radius `xl`) matching the final layout; a soft highlight sweeps across (`animate-shimmer`) only under `prefers-reduced-motion: no-preference`.

### 7.12 Empty state — an `illustration` node (usually `<Illustration name="…" />`) or the lucide icon in a 64 px soft brand disc; title `type-subheading`; one line `text-2`; optional single primary button; `boxed` adds a dashed card.

### 7.13 KDS ticket
D39: `bg-surface` with a `border-border` edge (follows light/dark). One header row: order no (`text-2xl`) + table chip + timer on the right (`text-xl`, icon + `mm:ss`, `h:mm:ss` past an hour); a second line only when it carries the "new" chip or "may be late / late" words. Body: item lines `text-xl` with a `2×` ink badge and a 48 px tick; notes in a `bg-warning-bg` / `text-warning` box; footer: the advance button (`lg`, 48 px, full width).

### 7.14 Data table (admin)
`surface-card` frame (radius `2xl`), header row on `surface-2` with a hairline, zebra `surface`/`surface-2`, row hover `brand-soft`, 48 px rows, sortable headers `aria-sort`, horizontal scroll on < md with first column sticky. Empty/loading per §2.4 of `02_AppFlow.md`.
**Responsive lists:** row lists with an actions column (Tables, Staff) render as stacked cards below `md` (768 px) — facts on top, the actions as a full-width wrapping row of 48 px buttons — and as the real table from `md` up, so there is no horizontal scrolling at 390 px (`features/admin/ResponsiveList.jsx`).

---

> **Update (2026-12-21):** the admin Tables page is always a tile grid (with a small QR preview) and Staff is always cards (`ResponsiveList cardsOnly`); the other lists keep the table-from-`md`, cards-below pattern. The waiter's inbox cards stay a link to the review screen (W2): confirm and reject are never on the card.

### 7.15 Primitives added in the visual refresh (all exported from `components/ui`)
| Component | Props (all optional unless marked) | Notes |
|---|---|---|
| `IconTile` | `icon` (required, lucide component), `tone` (brand · success · warning · danger · info · violet · teal · neutral), `size` sm 32 · md 40 · lg 48, `solid` | Rounded tinted square, decorative (`aria-hidden`); `solid` = brand gradient + glow |
| `StatCard` | `label`, `value` (node, e.g. `<Money/>`), `icon`, `tone`, `hint`, `trend={{direction: 'up' / 'down' / 'flat', label}}`, `loading`, `emphasis="warning"`, `as` (+ link props) | KPI card (`raised`); with `as` the whole card is a link with a chevron. Value uses `type-stat` |
| `SectionHeader` | `title`, `subtitle`, `action`, `as` (heading level, default h2) | Heading row that wraps on phones |
| `Chip` / `ChipRow` | `active`, `count`, `icon`, `as`; `label` on the row | Pill filter, 44 px (48 staff), `aria-pressed`; active = brand gradient. The row scrolls sideways, bleeds to the screen edge (assumes `p-4` page padding), no scrollbar. Chips that are links: `as={Link}` + `aria-pressed={undefined}` + `aria-current` |
| `Avatar` (= `Initials`) | `name`, `src`, `label`, `size` sm/md/lg, `tone` | Initials (titles like "মোঃ"/"Md." skipped, Bangla vowel signs kept) on a tone picked from the name, or an image; decorative unless `label` is given |
| `PriceTag` | `paisa`, `compareAtPaisa`, `compareLabel` (screen-reader word), `prefix`, `suffix`, `size` sm/md/lg/xl, `tone="brand"` | Bold tabular ৳ price; `prefix`/`suffix` are translated by the caller |
| `Badge` | `tone`, `dot`, `icon` | Small soft pill; always with a label |
| `Illustration` | `name` plate · receipt · bell · chart · search · table | Inline SVG scene for `EmptyState illustration` |
| `Card` | `variant`, `interactive`, `selected`, `padding` | See §7.3 |
| `PageHeader` (components) | `title`, `subtitle`, `actions`, `icon` | `icon` draws an `IconTile` lg before the title |

Tones (`TONES`) are token pairs only: brand = `brand-soft-2`/`brand-soft-fg`, success/warning/danger/info = their `-bg`/text, violet = status preparing, teal = status paid, neutral = `surface-2`/`text-2`. The primitives are separate modules, so a screen that does not import one does not ship it (customer first-load budget, 04 §9).

### 7.16 App shell
- **Staff top bar** (`StaffLayout`): sticky, `surface` at 90 % with blur and a hairline; left a gradient logo tile + wordmark (the wordmark is screen-reader-only below `sm`); app switcher = pills with a lucide icon each (admin `LayoutDashboard`, waiter `ConciergeBell`, kitchen `ChefHat`, cashier `Banknote`, super `ShieldCheck`), active = `brand-soft` pill + 4 px primary bar on the header edge (`aria-current` from the router). On phones the switcher is a second row where only the current app shows its word. Right side: connectivity badge, user chip (avatar + name + role from `md`; avatar alone on phones with an accessible name), install, theme, language, logout (icon only on phones, name kept for screen readers). Page padding 16 / 24 / 32. The root does not set `bg-bg` (the body glow shows through).
- **Admin navigation** (`AdminLayout`): from `md` a sticky sidebar card (15 rem) with an icon per entry; active = `brand-soft` fill + 4 px primary bar on the left. On phones a row of icon pills scrolls sideways inside its own box (the page never overflows at 390 px) and keeps the current page in view; active = brand gradient pill.
- **PageHeader**: `type-title`, optional `icon`, subtitle `type-meta`, actions wrap, 24 px below.

### 7.17 Logo usage
- **Public product pages** (home, login): the RestoQR wordmark (`BrandLogo`, orange, light and dark PNGs in `public/brand/`).
- **Restaurant areas** (staff header, customer menu header): the restaurant's own uploaded logo, never ours. With no upload the default is the RestoQR wordmark (staff) or its square mark `BrandMark` (customer). The owner changes it in Settings.
- Customer first-load JS is at 149.7 kB of 150: do not add logo code to the customer bundle beyond `BrandMark`.

### 7.18 Site chat (D79, `features/chat/`, flow in `02` H11)
Public marketing pages only, lazy-loaded after idle. **Launcher:** a round `bg-primary text-primary-text` button (48 px on phones, 56 px from `sm`) fixed bottom-right with the safe-area insets (`chat-launcher` in `index.css`), `elevate-lg` (it floats), one `pop-in` on arrival and nothing after; its picture is one speech bubble with two text lines drawn as SVG in `currentColor` (the 3D set has no chat bubble; no sparkle, no face, no gradient, no glow). The unread dot is a `surface` disc ringed in `primary` (5.18 / 6.70 against the button). While its panel is open on a phone the button is hidden; from `sm` it turns into the close button under the panel. **Panel:** `role=dialog aria-modal`, `surface`, hairline `border-soft`, `rounded-3xl`, `elevate-lg`. Phones: a bottom sheet (`chat-panel`, 92 dvh, a scrim; the start form takes only the height it needs). From 40 rem: 380 px wide, up to 70 dvh (max 40 rem), anchored 4 rem above the launcher. **Header band:** `bg-primary text-primary-text` (never white on `brand-600` or lighter), the RestoQR square mark on a `surface` tile, *RestoQR সহায়ক* (`text-lg` bold) and the automated-assistant line, a 44 px close button whose hover is `primary-hover` and whose focus outline is `primary-text` (the page's orange outline would vanish on the band). **Body:** assistant bubbles `surface-2` / `text` (radius `2xl`, the corner by the speaker squared), the visitor's bubbles `primary` / `primary-text`; the quick questions are `Chip` pills (actions, so no `aria-pressed`) in a wrapped row inside the log until the first question, then one compact *প্রশ্নগুলো* disclosure above the composer (its list capped at 10 rem); the composer is a 2-500 character textarea (Enter sends, Shift+Enter newline, a counter from 400) with an icon send button named *প্রশ্ন পাঠান*; a permanent row of two buttons (*প্রতিনিধির সাথে কথা বলুন* on WhatsApp, *কল করুন*) sits under it, only when `VITE_CONTACT_PHONE` is set. Typing indicator: three dots fading in turn (`chat-dot`, opacity only; still under reduced motion). The log is `role=log aria-live=polite` and focusable; Esc closes; focus returns to the launcher. Contrast pairs used (all computed): `primary-text` on `primary` 5.18 / 7.73, on `primary-hover` 7.31 / 10.37; `primary` link on `surface-2` 4.75 / 5.85; `text-2` on `surface-2` 6.99 / 8.89.

## 8. Accessibility baseline (non-negotiable)
- WCAG 2.2 AA. Keyboard reachable everywhere; visible focus; logical tab order.
- `lang` attribute follows i18n (already set), `dir=ltr`.
- Every image has `alt`; decorative → `alt=""`.
- Live regions: new-order alert (`role=status`), errors (`role=alert`).
- Colour never sole carrier (status, timers, availability "শেষ" label).
- Target size ≥ 24×24 CSS px absolute minimum (we use 44/48).
- Respect `prefers-reduced-motion` and `prefers-color-scheme`.
- Test with Bengali strings at 200 % browser zoom without horizontal scroll (customer pages).

## 9. Copy rules
- Bangla UI strings are the source; English mirrors. Tone: short, polite imperative (`অর্ডার পাঠান`, not `আপনি কি অর্ডার পাঠাতে চান?`).
- Prefer familiar loanwords where staff actually say them (`কনফার্ম`, `অর্ডার`, `বিল`, `টেবিল`).
- Errors say **what happened + what to do**; never expose codes or stack traces.
- No emoji in UI chrome. No exclamation marks except success confirmation.
