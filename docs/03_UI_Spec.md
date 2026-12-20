# 03 — UI Specification (design system)

> Status: **LOCKED for MVP**. Tokens are the only allowed source of colour/spacing/type. No raw hex, no arbitrary pixel values in components (`bg-[#abc]`, `p-[13px]` are lint-level violations).
> Stack: Tailwind CSS **4.3.5** (CSS-first `@theme`), React 19. Tokens live in `restoqr-frontend/src/index.css`.
> Contrast figures below are **computed WCAG 2.x ratios**, not estimates. Normal text needs ≥ 4.5, large text (≥ 24 px, or ≥ 18.66 px bold) and UI boundaries/icons need ≥ 3.

---

## 1. Principles

1. **Bangla first.** Layouts are designed around Bengali text (taller line-height, longer strings than English). English is the optional alternate; never design with English strings only.
2. **Three environments, three densities.** *Customer* = phone, thumb-reach, relaxed. *Waiter/Cashier/Admin* = tablet/desktop, dense but ≥ 44 px targets. *KDS* = wall screen, large type readable from 2 m, dark.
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
**Paper** `#fffaf5` (light app background, warm). **White** `#ffffff` (cards).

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
| `--color-bg` | `#fffaf5` (paper) | `#1c1917` | page background |
| `--color-surface` | `#ffffff` | `#292524` | cards, sheets, header |
| `--color-surface-2` | `#f5f5f4` | `#332f2d` | inset areas, table zebra, skeleton, hover |
| `--color-border` | `#d6d3d1` | `#44403c` | decorative dividers (1.44 / 1.7 — **not** for input edges) |
| `--color-border-strong` | `#78716c` | `#a8a29e` | **input/checkbox/segmented edges** (4.8 on white; ≥ 3 required) |
| `--color-text` | `#1c1917` | `#fafaf9` | 16.86 / 16.74 |
| `--color-text-2` | `#57534e` | `#d6d3d1` | 7.35 / 11.74 |
| `--color-text-3` | `#78716c` | `#a8a29e` | min allowed for captions/placeholders: 4.63 on paper / 6.93 on dark |
| `--color-primary` | `#c2410c` (brand-700) | `#fb923c` (brand-400) | filled buttons, links |
| `--color-primary-hover` | `#9a3412` (brand-800) | `#fdba74` (brand-300) | |
| `--color-primary-text` | `#ffffff` | `#1c1917` | text **on** primary: 5.18 / 7.73 |
| `--color-focus` | `#c2410c` | `#fb923c` | 2 px ring + 2 px offset |
| `--color-success` / `-bg` | `#15803d` / `#dcfce7` | `#4ade80` / `#052e16` | text 5.02 on white |
| `--color-warning` / `-bg` | `#b45309` / `#fef3c7` | `#fbbf24` / `#451a03` | |
| `--color-danger` / `-bg` | `#b91c1c` / `#fee2e2` | `#f87171` / `#450a0a` | 6.47 on white |
| `--color-info` / `-bg` | `#1d4ed8` / `#dbeafe` | `#60a5fa` / `#172554` | 6.7 on white |
| `--color-overlay` | `rgb(28 25 23 / 0.5)` | `rgb(0 0 0 / 0.6)` | modal scrim |

> ⚠️ **Rule: `text-3` is allowed only on `bg` and `surface`** (4.63 / 4.8). On light `surface-2` it measures **4.4** (fails); use `text-2` there. In dark mode `text-3` on `surface-2` is 5.25 (ok).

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

### 2.4 KDS timer colours (dark board `#0c0a09`, text `#fafaf9` = 18.92)
`ok #4ade80` (< 8 min, 11.34) · `warn #fbbf24` (8–15, 11.83) · `late #f87171` (> 15, 7.14). Colour is paired with the numeric `mm:ss`, and `late` also adds a ⚠ icon + pulsing border (respecting `prefers-reduced-motion`).

---

## 3. Theme rules (light / dark)

- Implementation: `:root` defines **light** tokens; `[data-theme="dark"]` overrides. Theme is chosen by: stored user pref (`localStorage.theme` = `light|dark|system`) → else `prefers-color-scheme`. Set the attribute **before first paint** (inline script in `index.html`) to avoid flash.
- **Per-surface defaults:** Customer = follows system. Waiter/Cashier/Admin = follows system. **KDS = always dark** (`data-theme="dark"` forced, uses `stone-950` board background), independent of the user pref.
- Tailwind v4: map tokens in `@theme { --color-bg: var(--bg); … }` or declare semantic tokens in `:root`/`[data-theme=dark]` and expose via `@theme inline`. Components use `bg-bg`, `bg-surface`, `text-text`, `text-text-2`, `border-border`, `bg-primary text-primary-text` — **never** `dark:` variants for colour (tokens already switch).
- Elevation in dark mode is expressed by **lighter surface**, not shadow. Light: `shadow-sm` on cards. Dark: no shadow, use `surface-2` + border.
- Images: no filter in dark mode. Logo has light and dark variants (`logo.url` + optional `logoDark.url`; fallback: render on a white pill).
- `color-scheme: light dark` on `<html>` so native controls/scrollbars follow.
- `<meta name="theme-color">` updates with the theme (`#ea580c` light shell kept for PWA manifest; runtime meta = `--color-bg`).

---

## 4. Typography

**Family:** `Noto Sans Bengali` (self-hosted via `@fontsource/noto-sans-bengali` 5.3.1, weights 400/500/700; already wired) with fallback stack `ui-sans-serif, system-ui, sans-serif`. It also carries Latin glyphs, so one family serves both languages. **No external font CDN** (offline PWA + privacy).
**Numerals:** use **Western digits (0–9)** for prices, order numbers and timers on all screens (unambiguous for cashiers and the kitchen); Bengali digits only inside translated prose strings. Currency prefix `৳` (U+09F3), no space: **`৳120`**. Thousand separators: none under 10,000, comma above (`৳12,500`).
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
| `text-kds` | 28 / 40 (item lines), 40 / 52 (order no./timer) | 700 | KDS only, readable at 2 m |

Weights allowed: 400, 500, 700 only.

---

## 5. Spacing, layout, shape

- **Base unit 4 px.** Allowed spacing scale (Tailwind steps): `0, 1(4), 2(8), 3(12), 4(16), 5(20), 6(24), 8(32), 10(40), 12(48), 16(64)`. Gaps between sibling cards: 12 (phone) / 16 (tablet+). Page padding: 16 phone, 24 tablet, 32 desktop. Max content width: customer 480 px centered; staff panels fluid; admin forms 720 px.
- **Public home (§ H1 in 02):** content width `w-site` = 72 rem; sections breathe at `py-12` (phone) / `py-16` (`md`+) and alternate `bg` / `surface-2` (never `text-3` on `surface-2`); the hero preview uses the real component styling (customer card, KDS ticket on `kds-board`, bill rows) and is `aria-hidden` because the adjacent text says the same; no photography or stock illustration (§6 stands), icons only from lucide. Primary button stays `bg-primary text-primary-text`.
- **Touch targets:** customer ≥ 44×44 px; staff tablet ≥ **48×48**; KDS ≥ 64 px high; min 8 px between adjacent targets.
- **Breakpoints (Tailwind defaults):** `sm 640`, `md 768` (tablet), `lg 1024`, `xl 1280`. Customer is designed at **360 px width first**; waiter at 768–1024 landscape; KDS 1280+ and 1080p.
- **Radius:** `sm 6` (chips, inputs inside dense tables), `md 8` (inputs, buttons), `lg 12` (cards), `xl 16` (sheets/modals, top corners), `full` (badges, avatars, FAB).
- **Borders:** 1 px `--color-border`; interactive edges 1 px `--color-border-strong`.
- **Shadows (light only):** `sm: 0 1px 2px rgb(28 25 23 / .06)`, `md: 0 4px 12px rgb(28 25 23 / .08)` (sheets, popovers). No coloured shadows.
- **Safe areas:** sticky bottom bars add `padding-bottom: env(safe-area-inset-bottom)`; viewport meta already `viewport-fit=cover`.
- **Z-index scale:** `header 20 · sticky-bar 30 · dropdown 40 · modal-scrim 50 · modal 60 · toast 70`.
- **Motion:** durations `fast 100ms`, `base 160ms`, `slow 240ms` (modals); easing `cubic-bezier(.2,0,0,1)`. All motion wrapped in `@media (prefers-reduced-motion: no-preference)`. New-order highlight = 1.2 s background fade, no movement.

---

## 6. Iconography & imagery
- Icon set: **lucide-react** (add to TRD when first used), 20 px default (staff), 24 px (customer/KDS), stroke 1.75, `currentColor`. Icons never carry meaning alone (pair with text) except universally known (close, plus, minus, trash with aria-label).
- Menu images: delivered via Cloudinary transforms in `04_TRD.md §6`; always render inside a fixed-aspect box (`aspect-[4/3]`) with a `bg-surface-2` placeholder → no layout shift; `loading="lazy"` (except first 4), `decoding="async"`, `alt` = item name.
- No stock illustration in MVP. Empty states use a 48 px lucide icon in `text-3`.

---

## 7. Core components & states

Every interactive component implements **all** listed states. Disabled = `opacity .5` is **not** enough on its own; also `cursor-not-allowed` and (where meaning matters) a tooltip/helper text.

### 7.1 Button
Variants: **primary** (`bg-primary text-primary-text`), **secondary** (`bg-surface border-border-strong text-text`), **ghost** (`text-text-2`, hover `bg-surface-2`), **danger** (`bg-danger-700 text-white` → light `#b91c1c`; dark `bg #f87171 text #1c1917`). Sizes: `md` h-11 (44) px-4 · `lg` h-12 (48) px-5 text-lg · `kds` h-16 px-6.
| State | Spec |
|---|---|
| default | as variant |
| hover | primary → `primary-hover`; others → `surface-2` |
| active | `translate-y-px`, hover colour |
| focus-visible | 2 px `--color-focus` ring, 2 px offset (never removed) |
| disabled | opacity .5, no hover, `aria-disabled` |
| loading | label stays (width locked), leading spinner 16 px, `aria-busy`, click ignored |
Icon-only buttons need `aria-label`. Destructive actions never use primary.

### 7.2 Text input / textarea / select
Height 44 (staff 48), radius `md`, border `border-strong`, bg `surface`, text `text`, placeholder `text-3`. Label always visible above (no placeholder-as-label). Helper text `text-sm text-2`.
| State | Spec |
|---|---|
| focus | border `primary` + 2 px ring `focus` at 25 % opacity |
| error | border `danger`, message below with icon, `aria-invalid`, `aria-describedby` |
| disabled | `surface-2` bg, `text-3` |
| read-only | no border, plain text |
Numeric fields: `inputMode="numeric"`, `pattern`. PIN input: masked dots, `autocomplete="one-time-code"` off, big keypad on KDS/cashier modal.

### 7.3 Card / list row
`surface`, `radius lg`, 1 px `border`, padding 16. Interactive card: hover `surface-2`, focus ring, whole card is the hit area (a real `<a>`/`<button>`). Selected: 2 px `primary` border.

### 7.4 Status chip — see §2.3. `text-sm`, `radius full`, px-3 py-1, with 8 px leading dot **and** label.

### 7.5 Tabs / segmented control
`role=tablist`; selected = `surface` bg + shadow-sm + `text`; unselected = `text-2`. Min height 44. Arrow-key navigation.

### 7.6 Quantity stepper
`− n +` with 44×44 buttons, `n` is `tabular-nums`, announces value via `aria-live=polite`. `−` at 1 on a cart line → becomes trash (remove) with 5 s undo toast. Max 20.

### 7.7 Bottom sheet / modal
Scrim `--color-overlay`; sheet `surface`, `radius xl` (top), drag handle (customer sheet), focus trapped, `Esc`/scrim closes unless a form is dirty (then confirm). Max-height 90 dvh, internal scroll. Modals announce via `role=dialog aria-modal aria-labelledby`.

### 7.8 Toast
Bottom-center (phone) / top-right (desktop), 4 s (errors 6 s, actions with Undo 5 s), `role=status` (errors `role=alert`), max 3 stacked. Never the only place an error appears for form failures.

### 7.9 Banner (inline)
`info|warning|danger|success` → `-bg` fill, `-` text, 4 px left border, icon + text. Used for offline, sold-out, ordersDisabled, socket-down.

### 7.10 Badge (connectivity) — `OfflineBadge` ✔B; `warning` styling; text from `offline.*`.

### 7.11 Skeleton — `surface-2` blocks matching final layout; shimmer only under `prefers-reduced-motion: no-preference`.

### 7.12 Empty state — icon 48 px `text-3`, title `text-lg`, one line `text-2`, optional single primary button.

### 7.13 KDS ticket
`surface` `#292524` on board `#0c0a09`, border-left 6 px in timer colour, header: `#order-no` (`text-kds` big) + table label + source badge; body: item lines `text-kds` 28; notes in a warning-tinted box (`#451a03` bg, `#fcd34d` text); footer: elapsed timer + advance button (`kds` size, 64 px).

### 7.14 Data table (admin)
Sticky header, zebra `surface-2`, row hover, 48 px rows, sortable headers `aria-sort`, horizontal scroll on < md with first column sticky. Empty/loading per §2.4 of `02_AppFlow.md`.
**Responsive lists:** row lists with an actions column (Tables, Staff) render as stacked cards below `md` (768 px) — facts on top, the actions as a full-width wrapping row of 48 px buttons — and as the real table from `md` up, so there is no horizontal scrolling at 390 px (`features/admin/ResponsiveList.jsx`).

---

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
