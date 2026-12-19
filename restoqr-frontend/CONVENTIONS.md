# Frontend conventions (read before adding a screen)

The spec is `docs/02_AppFlow.md` (screens, states, errors) and `docs/03_UI_Spec.md` (tokens, components). This file is only the *how*.
Tests that enforce it: `tests/tokenLint.test.js`, `tests/i18n.test.js`, `npm run check:contrast`, `npm run check:bundle`.

## Styling: tokens only
- Colours: `bg-bg bg-surface bg-surface-2 text-text text-text-2 text-text-3 border-border border-border-strong bg-primary text-primary-text`, `text-success|warning|danger|info` on `bg-*-bg`, status chips `bg-status-<status>-bg text-status-<status>-fg`. Kitchen board: `bg-kds-board bg-kds-ticket text-on-board`, timers `text-timer-ok|warn|late`.
- **Forbidden** (the token-lint test fails): raw hex, raw palette classes (`bg-stone-100`, `text-white`, `bg-red-50`), arbitrary values (`p-[13px]`, `w-[420px]`), `dark:` variants, `style={{…}}` (the production CSP is `style-src 'self'`), `uppercase`/`tracking-*`, weights other than normal/medium/bold.
- Need a size Tailwind has no token for? Add a named `@utility` in `src/index.css` (see `w-customer`, `max-h-sheet`). Spacing steps only: 0–6, 8, 10, 12, 16 (and `size-11/12/16` for 44/48/64 px targets).
- Type: `text-caption|sm|base|lg|xl|2xl|3xl`, `text-kds|kds-lg` (kitchen only). Icons: `lucide-react`, `size-5` (staff) / `size-6` (customer, kitchen), always `aria-hidden` unless alone.
- Motion: only `motion-safe:` or the classes in `index.css` (`animate-new-order`, `animate-shimmer`, `animate-late`).
- Touch targets: customer ≥ 44 px, staff ≥ 48 px, kitchen ≥ 64 px. Use the kit's `Button` sizes.

## Use the kit (`components/ui/index.js`)
`Button` (primary/secondary/ghost/danger, md/lg/kds, `loading`, `icon` + `aria-label`), `buttonClass()` for `<Link>`s, `Input/Textarea/Select` (label, hint, error), `Card`, `StatusChip`, `Tabs/TabPanel`, `Stepper`, `Sheet` (`variant="sheet|dialog"`, `dirty`), `ConfirmDialog`, `toast.success|error|info|undo`, `Banner`, `Skeleton/SkeletonList`, `EmptyState`, `DataTable`, `Money` (integer paisa → `৳120`), `Spinner`, `ThemeToggle`. Do not rebuild these.
Shared bits: `components/PageHeader`, `OfflineBadge`, `SocketStrip`, `LanguageToggle`; `lib/format.js` (Dhaka times, `mmss`, `dhakaDate`), `lib/useNow.js` (tickers), `lib/theme.js` (`forceTheme('dark')` for the kitchen board, release on unmount).

## i18n: every string through `t()`
- One JSON file per area: `src/i18n/locales/bn/<area>.json` and `en/<area>.json` (`customer`, `waiter`, `kitchen`, `cashier`, `admin`, `super`, `auth`). **Own your file; never edit another area's.** Top-level key = area name (`customer.menu.title`). Shared words live in `common.json`/`errors.json`/`shell.json`: reuse, don't duplicate (a key defined in two files fails the test).
- Strings are fetched lazily for the **active language only**: `main.jsx` waits for `i18nReady`, each area's routes are wrapped in `<Area name="...">` (`loadAreas`), and the language toggle calls `setLanguage()` (fetches the other language, then switches). Never call `i18n.changeLanguage` directly in app code; tests get both languages via `loadEverything()` in `tests/setup.js`.
- bn is the source; en mirrors with identical keys, same `{{placeholders}}`, no empty values. Bangla tone: short polite imperative (`অর্ডার পাঠান`); cash is **ক্যাশ**, never "নগদ" (that is Nagad). Numbers/prices/times in Western digits (use `Money`, `lib/format.js`).
- Plurals: `key_one` / `key_other` with `{{count}}`. No text literals in JSX or `aria-label/placeholder/title/alt/label` attributes.

## Data: the API is the source of truth
- `lib/api.js`: `api(path, {method, body, signal})` for authenticated calls (refresh-once-on-401, offline-aware), `publicApi` for login/customer. Errors are `ApiError {status, code, message, details}`; `code === 'NETWORK'` means offline.
- React Query per area: `src/features/<area>/api.js` exports hooks. **Query keys start with the area name** so realtime can invalidate them: `['orders', …]`, `['sessions', …]`, `['kitchen', …]`, `['calls', …]`, `['menu', …]`, `['restaurant', …]`, `['reports', …]`, `['refunds', …]`, `['audit', …]`, `['users', …]`, `['tables', …]`.
- Never show `err.message` or a code: `errorMessage(t, err)` from `lib/errors.js`; field errors via `fieldErrors(err)`.
- Money is **integer paisa** end to end. Totals shown before the server answers are estimates computed with `lib/pricing.js`; the server value wins after.
- Realtime: `StaffLayout` already mounts the socket; events just invalidate the matching query keys. To react (sound, toast) use `useSocketEvent(EVENTS.ORDER_NEW, handler)` from `lib/staffSocket.js`.
- Offline: queue-able actions go through `lib/syncQueue.js` `enqueue(type, payload)` + `registerSenders`; billing, refunds, menu edits need the server and are disabled offline (`useOnline()` + `offline.needsInternet`).

## Every data screen implements (02 §2.4)
loading (Skeleton in the final layout) · empty (icon + one line + the one next action) · recoverable error (inline `Banner` + Retry, keep stale data) · fatal error (full card + Retry/Home) · offline · forbidden/404 (staff → role home; customer → friendly card, never reveal other tenants).

## Done means
`npm test && npm run lint && npm run build && npm run check:bundle && npm run check:contrast` all pass, with tests for the screen's states and its main action (Vitest + Testing Library; mock `fetch`, not the hooks).
