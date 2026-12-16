# Kukkut frontend audit: findings (2026-12-17)

Branch `frontend-audit`, baseline commit `4ac42ab` (main). No app code was changed for this audit.

**Fill in the Decision column** for each row with `accept`, `reject` or `change: <your note>`. Only accepted or changed
rows get implemented.

> Note on the brief: it describes a "Polyhouse" sensor/IoT dashboard, but this repo is **Kukkut**, a poultry-farm
> planner (shed designer in 3D, cost, earnings, loan, risk and a bank report). There are no sensor readings or
> real-time data. The audit covers the app that is here, and the benchmarks were chosen to match it (section 3).

## 1. Scores per route

How these were measured (details and caveats in section 5):
- Lighthouse ran on a **production build served locally** (`vite preview`, uncompressed, one process), so the absolute
  performance numbers are lower than on Cloudflare. Compare routes with each other rather than with the web.
  - "Desktop" scores come from Unlighthouse's desktop mode, which still throttles like a slow connection: the home
    page row (plain Lighthouse `--preset=desktop`) shows what an unthrottled desktop run gives.
  - **CLS (layout shift) does not depend on the network**, so those values are reliable.
- axe counts are failing elements (critical + serious + moderate + minor) at 1440 px · 390 px, light and dark theme.
- Signed-in routes (`/dashboard`, `/account`, `/farm`, `/admin`) were checked with axe and screenshots only.
  Unlighthouse cannot sign in.

| Route | Lighthouse mobile P / A / BP / SEO | CLS mobile | Lighthouse desktop P / A / BP / SEO | axe light (1440 · 390) | axe dark (1440 · 390) |
|---|---|---|---|---|---|
| `/` | 73 / 96 / 100 / 92 | 0 | 99 / 96 / 100 / 92 | 0 · 0 | 1 · 1 |
| `/account` | – | – | – | 13 · 13 | 13 · 13 |
| `/admin` | – | – | – | 0 · 0 | 0 · 0 |
| `/cookies` | 92 / 100 / 100 / 92 | 0.001 | 70 / 100 / 100 / 92 | 0 · 0 | 0 · 0 |
| `/dashboard` | – | – | – | 0 · 0 | 0 · 0 |
| `/demo` | 70 / 95 / 100 / 92 | 0.133 | 57 / 100 / 100 / 92 | 0 · 2 | 0 · 2 |
| `/demo/ask` | 86 / 100 / 100 / 58 | 0.033 | 65 / 100 / 100 / 58 | 0 · 0 | 0 · 0 |
| `/demo/chickens` | 74 / 95 / 100 / 58 | 0.157 | 62 / 100 / 100 / 58 | 0 · 2 | 0 · 2 |
| `/demo/climate` | 76 / 95 / 100 / 58 | 0.133 | 62 / 100 / 100 / 58 | 0 · 2 | 0 · 2 |
| `/demo/feed` | 78 / 94 / 100 / 58 | 0.133 | 62 / 100 / 100 / 58 | 0 · 2 | 0 · 2 |
| `/demo/manure` | 81 / 94 / 100 / 58 | 0.048 | 61 / 100 / 100 / 58 | 0 · 2 | 0 · 2 |
| `/demo/money/cost` | 84 / 100 / 100 / 58 | 0.047 | 63 / 100 / 100 / 58 | 0 · 0 | 0 · 0 |
| `/demo/money/earnings` | 83 / 97 / 100 / 58 | 0.047 | 65 / 97 / 100 / 58 | 1 · 1 | 1 · 1 |
| `/demo/money/loan` | 84 / 98 / 100 / 58 | 0.047 | 65 / 98 / 100 / 58 | 1 · 1 | 1 · 1 |
| `/demo/money/report` | 61 / 100 / 100 / 58 | **0.859** | 52 / 100 / 100 / 58 | 0 · 0 | 0 · 0 |
| `/demo/money/risk` | 83 / 94 / 100 / 58 | 0.078 | 60 / 94 / 100 / 58 | 1 · 1 | 0 · 0 |
| `/demo/water` | 80 / 94 / 100 / 58 | 0.048 | 60 / 100 / 100 / 58 | 0 · 2 | 0 · 2 |
| `/farm` | – | – | – | 0 · 2 | 0 · 2 |
| `/farm/money/cost` | – | – | – | 0 · 0 | 0 · 0 |
| `/forgot-password` | 93 / 100 / 100 / 58 | 0.001 | 70 / 100 / 100 / 61 | 0 · 0 | 0 · 0 |
| `/login` | 93 / 100 / 100 / 58 | 0.001 | 72 / 100 / 100 / 61 | 0 · 0 | 0 · 0 |
| `/privacy` | 92 / 100 / 100 / 92 | 0.002 | 70 / 100 / 100 / 92 | 0 · 0 | 0 · 0 |
| `/reset-password` | – | – | – | 0 · 0 | 0 · 0 |
| `/signup` | 93 / 95 / 100 / 58 | 0.001 | 72 / 96 / 100 / 61 | 1 · 1 | 1 · 1 |
| `/start` | 93 / 100 / 100 / 92 | 0.001 | 71 / 100 / 100 / 92 | 0 · 0 | 0 · 0 |
| `/start/farm` (questions answered) | – | – | – | 0 · 2 | 0 · 2 |
| `/start/result` | 89 / 100 / 100 / 92 | 0 | 67 / 100 / 100 / 92 | 0 · 0 | 0 · 0 |
| `/support` | 92 / 100 / 100 / 92 | 0.001 | 70 / 100 / 100 / 92 | 0 · 0 | 0 · 0 |
| `/terms` | 92 / 100 / 100 / 92 | 0.002 | 71 / 100 / 100 / 92 | 0 · 0 | 0 · 0 |
| `/this-page-does-not-exist` | – | – | – | 1 · 1 | 0 · 0 |

SEO 58–61 on the workspace, login and form pages comes from their deliberate `noindex` tag (`src/lib/pageMeta.ts:94`)
and is correct. The "robots.txt invalid" failure is an artefact of the audit build. Neither is a finding.

**Bundle** (`audit/raw/vite-build.txt`, `audit/raw/route-chunks.txt`). Three chunks are over 250 kB:
- `exceljs` 927 kB and `jspdf` 399 kB load only when a report is exported.
- `three-core` 844 kB loads only on the 3D farm screen.

No public page downloads a chunk over 250 kB. The home page downloads 794 kB of JS and CSS (raw), and `/demo`
downloads 2,016 kB.

## 2. Summary: the five biggest problems

1. **Failure states are the weakest area:**
   - A failed calculation shows the browser's raw "Failed to fetch" and tells the farmer to "correct the configuration".
   - The Farm tab silently drops its figures while the header still says "Up to date".
   - The dashboard reports "0 saved setups" when it could not load them (F07–F09).
2. **Phones:** the main shed-editing controls (size steppers, View/Edit, undo/redo) are 28 px touch targets against
   the 44 px minimum, and the current tab can scroll out of sight in the tab bar (F11, F12).
3. **Layout shift on phones.** The figures row in the header appears only after the calculation returns, which pushes
   the whole page down. CLS is 0.13–0.16 on the farm sections and 0.86 on Report; under 0.1 counts as good (F10).
4. **First run for a signed-in user** opens a 2 × 2 m shed that is already invalid ("a size is outside the allowed
   range") and saves it as a draft on the dashboard (F13).
5. **Accessibility is otherwise strong** (Lighthouse a11y 94–100). Six WCAG A/AA failures remain, each a small fix:
   two unnamed buttons, an unnamed slider, a colour-only link, a logo link whose name differs from its text, and two
   contrast misses (F01–F06).

## 3. Benchmarks (Phase 2)

| App | Why it was picked | How it was compared |
|---|---|---|
| **Farmbrite** (farm-management SaaS: livestock incl. poultry, records, P&L and reports, web + mobile) | The closest established SaaS that combines farm records with money reports, like Kukkut's cost/earnings/report flow | Public product pages and store/review listings only (no account) — so comparisons are about structure and features, **JUDGEMENT** |
| **Flock Tracker** (Indian broiler record-keeping app, Android) | Same users and devices as Kukkut: Indian poultry farmers on phones, FCR, feed, mortality and profit per flock | Play Store listing only — **JUDGEMENT** |
| **Vercel dashboard (Geist design system)** | Best-in-class general dashboard, and its design rules are public, so it can be cited rather than remembered | Geist's published guidance on typography, skeletons, empty and error states |
| (reference) Australian Dept of Agriculture design system, "Loading, error and empty states" | A public agri-sector design system covering exactly the states that are weakest here | Published pattern |

| Dimension | Kukkut today (evidence) | Benchmark practice | Gap |
|---|---|---|---|
| Information hierarchy & navigation | Clear: Farm, Cost, Earnings, Loan, Risk, Ask AI and Report tabs, plus an "In short" summary card on each step (`demo-*-1440.png`) | Farmbrite groups by records → reports; Vercel uses a persistent top nav with the current location always visible | On phones the current tab can scroll off-screen (F12) |
| Type scale, spacing, colour, consistency | Tokens exist for colour (`index.css`), but font sizes are set ad hoc: 177 arbitrary `text-[NNpx]` uses (`raw/code-scan.txt` §2); spacing sticks to Tailwind's scale | Geist exposes a named type scale (heading-72…14, label, button, copy) as preset classes | No named type scale (F14) |
| Data display (figures, units, timestamps) | Units are always shown (₹ L, m², kg) and losses are in red with a minus sign; there's no time series because this is a planning tool, not live data | Farmbrite and Flock Tracker show per-batch profit/FCR; Kukkut already covers these at plan level | No gap worth a finding; dark-mode red is slightly too dark (F05) |
| Loading / empty / error | Loading uses skeletons (good, `demo-money-cost-state-loading-390.png`) and the empty dashboard is good, but error states are weak (see summary) | Geist: errors say what happened and carry an identifier for system errors; skeletons are not left standing as empty states. Agri DS: say what went wrong, what the user can do, and offer a retry | F07–F09 |
| Forms & validation | `/start` shows inline, translated errors (good); login/signup/forgot use the browser's own bubbles and the provider's raw English messages | Geist: field errors use the input's own error state | F15, F16 |
| Responsiveness & touch targets | Layouts adapt well at 390 px, but measured targets under 44 px include steppers 28 px, glossary "?" 16 px, viewport tools 36 px, header account button 36 px and footer links 24 px tall | 44 px minimum (Apple HIG), which is also what the brief asks for | F11 |
| Accessibility | Lighthouse a11y 94–100 and most routes have 0 axe violations; six A/AA failures | — | F01–F06, F17, F19 |
| Perceived performance | Skeletons on steps; lazy routes; heavy libraries loaded on demand; CLS from the late figures row | Vercel reserves space for late content | F10, F23 |
| Micro-interactions | Hover and active states on tabs and buttons, a pressed scale on buttons, reduced motion respected everywhere checked | — | No finding |

## 4. Findings

Labels: **MEASURED** means a tool or a screenshot shows it; **JUDGEMENT** is my opinion. Paths under `screenshots/`
are relative to `audit/`.

| ID | Page/Component | Issue | Evidence (screenshot path or metric) | Production reference | Proposed fix | Priority | Effort | Decision |
|---|---|---|---|---|---|---|---|---|
| F01 | Farm screen, View/Edit toggle (`src/components/farm/ViewportTools.tsx:29-42`) | **MEASURED.** On phones the two mode buttons show only an icon (the label is `hidden sm:inline`), so screen readers announce them as unnamed buttons. axe: `button-name`, critical | `raw/axe/demo-390.json` (same on 9 farm routes at 390 px); `screenshots/demo-390.png` | WCAG 4.1.2; Geist icon buttons always carry a label | Add `aria-label={label}` to each button; the visible text stays hidden on phones | P0 | S || accept (owner: "fix all", 2026-12-17) |
| F02 | Earnings, "If the price changes" slider (`src/components/farm/PriceSensitivity.tsx:123`) | **MEASURED.** The slider thumb has no accessible name, so a screen reader says "slider, 95" without saying what it changes. axe: `aria-input-field-name`, serious | `raw/axe/demo-money-earnings-1440.json`; Lighthouse a11y 97 on this route | WCAG 4.1.2 | Pass the visible label ("Sale price" / "Feed price", per the active toggle) as `aria-label` on the Radix slider thumb | P0 | S || accept (owner: "fix all", 2026-12-17) |
| F03 | Sign-up, "Already have an account? Login" | **MEASURED.** The link is told apart from the sentence by colour alone, at 1.17:1 against the surrounding text. axe: `link-in-text-block`, serious | `raw/axe/signup-1440.json`; `screenshots/signup-1440.png` | WCAG 1.4.1 | Underline the link (it already underlines on hover; make that the resting style) | P0 | S || accept (owner: "fix all", 2026-12-17) |
| F04 | Logo link in the site and auth headers | **MEASURED.** `aria-label="Go to home page"` replaces the visible word "Kukkut". A voice-control user who says "click Kukkut" gets no match. Lighthouse `label-content-name-mismatch` fails on every scanned route | `raw/unlighthouse-mobile/reports/login/lighthouse.json` (selector `header a.lg:invisible`); `raw/lighthouse-home/mobile.json` | WCAG 2.5.3 Label in Name (Level A) | Use a name that starts with the visible text, e.g. `aria-label="Kukkut, home"`, in all header variants (one shared component where possible) | P0 | S || accept (owner: "fix all", 2026-12-17) |
| F05 | Dark theme, red "loss" figures (`--destructive` token) | **MEASURED.** Red `#de6254` on the dark card `#282320` is 4.42:1; small text needs 4.5:1. Seen on the home estimate card ("−₹1.94 L") and the risk badges | `raw/dark/axe/home-1440.json`; `raw/unlighthouse-mobile/reports/demo/money/risk/lighthouse.json` (color-contrast) | WCAG 1.4.3 | Lighten the dark-theme `--destructive` slightly, enough for ≥4.5:1 on card and muted surfaces. This changes one colour token, dark theme only | P0 | S || accept (owner: "fix all", 2026-12-17) |
| F06 | 404 page | **MEASURED.** The big "404" is gold (`text-straw`, `#e4ab25`) on near-white: 1.94:1. Large text needs 3:1. axe: `color-contrast`, serious | `raw/axe/this-page-does-not-exist-1440.json`; `screenshots/this-page-does-not-exist-1440.png` | WCAG 1.4.3 | Either mark the number decorative (`aria-hidden`, the heading below already says "page not found"), or use a darker gold. **Your call**: the first keeps the brand colour | P0 | S || accept (owner: "fix all"; chosen: mark the 404 number decorative, keep the brand gold; darker gold only if axe still fails) |
| F07 | Money steps, calculation error (`src/hooks/useFarmCalculations.ts:65`, `src/components/workspace/StepPage.tsx:104-112`) | **MEASURED.** With the server unreachable the page shows the browser's raw "Failed to fetch", then "Please correct the configuration and try again". That blames the farmer for a network problem. The fallback text 'Calculation failed' is English-only | `screenshots/demo-money-cost-state-api-error-1440.png` | Geist error guidance: say what happened and what to do; Agri DS: plain-language cause + retry | Map errors to translated messages by cause (offline / server unreachable, server error, invalid input). Show the configuration hint only for an invalid-input (400) response, and keep the technical detail for Sentry | P1 | M || accept (owner: "fix all", 2026-12-17) |
| F08 | Farm tab when the calculation fails | **MEASURED.** The section subtitles ("1 shed, 98 m²" …), the header figures and the "In short" card silently disappear. No message appears, and the header still says "Up to date" | `screenshots/demo-state-api-error-1440.png` vs `screenshots/demo-1440.png` | Geist / Agri DS: a failed load is shown, never silently dropped | Show the same translated error and Retry (F07) on the Farm tab, and switch the header status to a "Couldn't update" state | P1 | M || accept (owner: "fix all", 2026-12-17) |
| F09 | Dashboard stats when saved setups fail to load | **MEASURED.** The error card and "Try again" are good, but the stats above still say "Saved setups 0 · Total area 0 m² · Last updated None yet", which is false when nothing loaded | `screenshots/dashboard-state-api-error-390.png` | Geist: don't present placeholder values as data | Show "—" (or hide the stats row) while `saved.isError` | P1 | S || accept (owner: "fix all", 2026-12-17) |
| F10 | Farm screens on phones: header figures row (`src/pages/farm/FarmTabBar.tsx`, `dl[data-testid=top-figures]`) | **MEASURED** CLS: 0.13–0.16 on the farm sections and **0.859 on Report** (mobile); the shifting element is the main content panel. **JUDGEMENT** on the cause: the "Total cost / Loss a month" row renders only once the calculation returns, pushing everything below it down | Lighthouse `layout-shifts` in `raw/unlighthouse-mobile/reports/demo/money/report/lighthouse.json`; `screenshots/demo-money-cost-state-loading-390.png` (no figures row) vs `screenshots/demo-money-cost-390.png` (row present) | Vercel reserves space for late content | Reserve the row's height while calculating (skeleton values in the same layout), then re-measure CLS. If CLS on Report stays high, investigate that page separately before changing more | P1 | M || accept (owner: "fix all", 2026-12-17) |
| F11 | Touch targets on phones (shared `Button` sizes and a few one-offs) | **MEASURED** at 390 px (a sample of items under 44 px): size/flock steppers `−`/`+` 28×28, the main editing controls; View/Edit 30×28; Undo/Redo 28×28; glossary "?" buttons 16×16; viewport tools (zoom, frame, reset, camera) 36×36; header account button ("Guest") 36×36; "Use recommended" / "Start blank" 32 tall; footer links 24 tall | `raw/axe-summary.json` → `smallTargets` per route | Apple HIG 44 pt; the brief's 44 px minimum | Add a touch-size variant to the shared `Button` (44 px on coarse pointers, unchanged look on desktop) and use it for steppers, viewport tools, mode toggle and undo/redo. Give the glossary "?" an invisible 44 px hit area (padding plus negative margin) so the layout does not move | P1 | M || accept (owner: "fix all", 2026-12-17) |
| F12 | Farm tab bar on phones (`src/pages/farm/FarmTabBar.tsx`) | **MEASURED.** On `/demo/ask` (and Report) the current tab is scrolled out of view, so the bar shows no selected tab | `screenshots/demo-ask-390.png`, `screenshots/demo-money-report-390.png` | Navigation keeps the current location visible (Geist / Vercel tabs) | Scroll the current tab into view on route change (`scrollIntoView({ inline: 'nearest', block: 'nearest' })`) and add a soft edge fade so the bar visibly scrolls | P1 | S || accept (owner: "fix all", 2026-12-17) |
| F13 | New farm for a signed-in user (`/farm`) | **MEASURED.** A new account opens a 2 × 2 m shed with "Finish your shed first: State, District, a size is outside the allowed range". Opening it also saves a "Continue your draft · 2 × 2 m" card on the dashboard. **JUDGEMENT:** it should not start in an error state | `screenshots/farm-state-longname-1440.png`; `screenshots/dashboard-state-api-error-390.png` (draft card) | Farmbrite and similar tools open new records from defaults that are valid | Start a new farm from the recommended size, or show the "Use recommended / Start blank" choice before drawing an invalid model. Save a draft only after the first real edit. **Please confirm** the intended first-run behaviour before I change it | P1 | M || accept (owner: "fix all"; chosen: open a new farm from the recommended shed, save a draft only after the first real edit) |
| F14 | Type scale (40+ files; worst: `Landing.tsx` 16, `YearPlan.tsx` 12, `steps.tsx` 10) | **MEASURED.** 177 arbitrary font sizes (`text-[12px]` 65, `[15px]` 39, `[13px]` 29, `[14px]` 25, `[17px]` 10, `[16px]` 9) and 2 × `text-[9px]` (month initials in `ReferenceCards.tsx:70`, chart labels in `ReturnsPanel.tsx:131`) | `raw/code-scan.txt` §2 | Geist: named type presets instead of raw sizes | Add named sizes to `tailwind.config.ts` that match today's values, so nothing looks different, then replace the arbitrary classes file by file. Raise the 9 px labels to 11 px | P2 | L || accept (owner: "fix all", 2026-12-17) |
| F15 | Login / sign-up / forgot password forms | **MEASURED.** Empty submit shows the browser's own bubble ("Please fill out this field."), in the browser's language rather than the app's, unlike `/start`, which shows inline, translated errors. **JUDGEMENT:** inconsistent for a Hindi/Marathi app | `screenshots/signup-state-validation-390.png` vs `screenshots/start-state-validation-390.png` | Geist: errors on the field itself | `noValidate` on the three forms, with inline translated errors next to each field (`aria-describedby`, `aria-invalid`), using the pattern `/start` already uses | P1 | M || accept (owner: "fix all", 2026-12-17) |
| F16 | Auth error messages (`src/services/auth.service.ts:59` and similar) | **MEASURED.** The sign-in error shows the provider's raw text ("Invalid login credentials"), which is not translated | `screenshots/login-state-wrong-password-1440.png` | — | Map known auth error codes (bad credentials, email taken, rate limited, weak password) to translated messages, with a generic translated fallback | P2 | S || accept (owner: "fix all", 2026-12-17) |
| F17 | Account page (`src/pages/auth/AccountPage.tsx`) | **MEASURED.** There is no `<main>` landmark, so all content sits outside landmarks (axe `landmark-one-main` + `region`, 13 elements) | `raw/axe/account-1440.json` | WCAG 1.3.1 (best practice) | Wrap the page content in `<main>`, as the other signed-in pages do | P1 | S || accept (owner: "fix all", 2026-12-17) |
| F18 | Account page layout | **JUDGEMENT.** Name and email appear twice (header card and "Account" card), and the page has two "Account" headings. "Logout" is a filled red button, the style used for destructive actions, though logging out loses nothing. Labels are in capitals with colons ("EMAIL VERIFIED:") | `screenshots/account-1440.png` | Vercel account settings: one identity block, sign-out as a plain secondary action | Remove the duplicate block, make Logout a secondary button, and use sentence-case labels without colons | P2 | S || accept (owner: "fix all", 2026-12-17) |
| F19 | Loan and Risk steps | **MEASURED.** Heading levels skip from h1 to h3 (axe `heading-order`) | `raw/axe/demo-money-loan-1440.json`, `raw/axe/demo-money-risk-1440.json` | WCAG 1.3.1 | Make those section headings h2; the look stays the same | P1 | S || accept (owner: "fix all", 2026-12-17) |
| F20 | Report step, bottom bar on phones | **JUDGEMENT.** On the last step the sticky bar has only "Back", and the green "Download PDF" button scrolling behind the 95 % opaque bar looks like a faded, broken button | `screenshots/demo-money-report-390.png`; `raw/check-report-bottom-390.png` | — | Make the bar fully opaque, or put the primary action (Download PDF) in its right slot on the last step | P2 | S || accept (owner: "fix all", 2026-12-17) |
| F21 | Dashboard, first visit (empty) | **JUDGEMENT.** A brand-new user sees "Welcome back", a stats row of zeros ("0 · 0 m² · None yet") and two identical "New shed" buttons | `screenshots/dashboard-state-empty-longname-1440.png` | Geist: an empty state replaces the data and offers one main action | For accounts with no saved setups: say "Welcome" (not "back"), hide the stats row, and keep one "New shed" button | P2 | S || accept (owner: "fix all", 2026-12-17) |
| F22 | Admin page for a non-admin | **MEASURED:** a 403 appears in the console. **JUDGEMENT:** the page offers a "Refresh" button that cannot help, and no way back | `screenshots/admin-1440.png`; `raw/console.json` | — | When forbidden, hide Refresh and link to the dashboard | P2 | S || accept (owner: "fix all", 2026-12-17) |
| F23 | Home page JavaScript for anonymous visitors | **MEASURED.** The landing page downloads the 100 kB Supabase auth client even when nobody is signed in. Mobile TBT is 370 ms on the local build. **JUDGEMENT:** loading it only when a session exists, or on auth pages, would cut that | `raw/route-chunks.txt` | Vercel: keep marketing pages light | Load the auth client lazily when no stored session exists; measure TBT before and after. Touches auth start-up, so it needs care | P2 | M || accept (owner: "fix all", 2026-12-17) |

## 5. Method, and what was checked but is not a finding

- **Stack:** production build (`vite build`) served on :5390, the real backend on :5391 with an in-memory database,
  and the e2e mock of Supabase Auth on :5392. No real accounts were created and no dev or production data was touched.
- **Tools:**
  - axe-core 4.10 via `@axe-core/playwright`, tags wcag2a/aa, wcag21a/aa, wcag22aa and best-practice, at 1440 and
    390 px, in light and dark theme
  - Unlighthouse 0.16.3 (mobile throttled, desktop) on 21 routes
  - Lighthouse 12.6.1 directly for `/`, which Unlighthouse refused to queue as a single URL
  - Playwright screenshots, including the panel-scrolled `-scroll<n>` shots
- **Reduced motion is on for screenshots and axe.** The home page's CSS scroll reveal is keyed to the real viewport, so
  full-page shots without it showed blank sections, and axe read half-faded text as low contrast. The reveal itself is
  well built: no JavaScript, off under reduced motion, visible when printed. Not a finding.
- **Not findings, after checking:**
  - The home-page "contrast" hit from the first pass (text caught mid-fade).
  - The blank area under the money steps in full-page shots: the window does not scroll there, the panel does.
  - The dashboard skeletons in the API-error state: after React Query's retries it shows a proper error and Retry.
  - `/start/result` jumping to `/start/farm`: by design, spec section 3.
  - `noindex` on login and workspace pages.
  - `robots.txt` (fine on production).
  - Both `<img>` tags have `alt`.
  - No clickable `div`s.
  - Hex colours in the 3D scene: three.js materials, not UI.
- **Not covered:**
  - Hindi and Marathi layouts (longer strings).
  - Real phones and slow networks.
  - The AI advisor with a model running.
  - PDF and Excel output.
  - Lighthouse on signed-in pages.
- Everything raw is in `audit/raw/`; how to re-run it is in `audit/README.md`.

Sources for section 3: [Farmbrite livestock software](https://www.farmbrite.com/livestock-software),
[Farmbrite on Capterra](https://www.capterra.com/p/136765/Farmbrite/),
[Farmbrite, FAO agritech observatory](https://agritechobservatory.review.fao.org/ru/farmbrite),
[Flock Tracker on Google Play](https://play.google.com/store/apps/details?id=com.flocktracker),
[Geist typography](https://vercel.com/geist/text), [Geist skeleton](https://vercel.com/design/skeleton),
[Geist error](https://vercel.com/geist/error), [Geist empty state](https://vercel.com/geist/empty-state),
[Australian Dept of Agriculture: loading, error and empty states](https://design-system.agriculture.gov.au/patterns/loading-error-empty-states).
