---
date: 2026-12-22
status: approved by the owner 2026-12-22, with the design answers in section 3
branch: frontend-rebuild
follows: the farm manager ("Run"), a separate spec after this one ships
---

# Frontend rebuild: one simple farm app

## 1. Why

The owner finds the current look out of place and the screens crowded. From the code and `PRODUCT.md`:

- The home page is cinematic (3D dawn scene, photo bands), while the user is a first-time farmer on a low-cost phone.
- The home page and the farm editor feel like two different products.
- The farm screen shows seven sections, the 3D view, controls and seven tabs at once, against the product's own rule
  of one question per screen.

**Outcome:** the whole user interface is rebuilt as one calm, phone-first app. Every current feature still works and
every figure is unchanged.

**Success looks like:**
1. A first-time visitor gets from the home page to "will this farm make money?" without help. Planning their own farm
   needs a free account (owner's decision, 2026-12-22); the demo farm needs none.
2. Every item in the feature checklist (section 7) works in the new interface.
3. The calculation, export and backend tests pass without edits to their expected figures.
4. No old page or component is left in the code.

## 2. Scope

| Stays as it is | Rebuilt | Not in this project |
|---|---|---|
| `backend/`, `supabase/`, `shared/`, the API | Every page and layout | Farm manager: Today, daily entries, stock, tasks |
| `src/lib`, `src/services`, `src/types`, `src/context`, `src/hooks` (except the moves in 5.2) | Navigation, menus, dialogs, forms | Workers, invites, shared farms |
| The 3D engine: `components/farm/scene/`, `FarmModel`, `CameraController` | The controls around the 3D view | Live alerts on the 3D farm |
| PDF and Excel exports | Styling, type, colour, icons, drawings | New calculations or data |
| English, Hindi and Marathi | Home, sign-in, account, admin, legal pages | New languages |

URLs do not change, so share links, saved farms, emails and the installed app keep working.

## 3. Look

**Character:** field green, egg yolk and open sky. Bold and warm on the public pages; calm on the farm and money screens.

| Part | Decision |
|---|---|
| Surfaces | White page with whole bands of colour: `on-field` (deep green), `on-yolk`, `on-sky`. Each band refills the same colour variables, so everything inside follows |
| Action colour | Deep field green; yolk on the green band |
| Yolk | Bands, tiles, the logo and pictures. Never a small label, so it is not mistaken for a warning |
| Status colours | Red for a loss or error, amber for "verify" and warnings, green for good. Always with a word or icon, never colour alone |
| Type | Anek (Latin and Devanagari, drawn as one family) for headings and key figures, Mukta for the rest. Body text 17 px or more on a phone |
| Targets | At least 48 px high; one main button per screen |
| Pictures | One set of 3D pictures made for Kukkut (three birds, shed, feed, water, climate, manure, money, report, eggs), rendered by `scripts/render-art`. The farm's settings keep their small line drawings |
| Money | Rupee tables with aligned figures, a clear total line, and the source under each table |
| Text motion | Public pages: headings rise word by word, one statement fills in as it is scrolled, the coverage figures count up. Rupee figures never animate. Text is always split by word, because Devanagari letters must stay with their marks |
| Other motion | Pictures rise into place once and lift on hover. One loading screen on the public pages (see 4.4). All of it off under reduced motion |
| Page change | A coloured panel drops with the next page's 3D picture and name, waits until that page has loaded, then falls away: about 1.5 s. Tabs and steps inside one place change at once with a small rise |
| Dark mode | Its own character: the sky bands turn to dusk blue, the page to night |

The owner first chose fresh daylight and simple flat drawings (2026-12-22), then, after seeing them on the home page, asked
for text animations, 3D images and a more professional theme. This section records the result. The 3D farm is still first
on the home page and still fills the farm screen.

Text must reach 4.5:1 contrast on every band in both modes (measured lowest: 5.4:1).

## 4. Screens

### 4.1 Navigation

The seven farm tabs become five places: a bottom bar on a phone, a left rail on a laptop.

| Place | Holds | Existing URLs under `/farm`, `/demo`, `/start/farm` |
|---|---|---|
| **Farm** | The 3D farm and its seven sections | index, `/:section` |
| **Will it pay?** | The answer, then Cost, Earnings and Risk | `/money/cost`, `/money/earnings`, `/money/risk` |
| **Loan** | Bank loan and schemes | `/money/loan` |
| **Ask** | The AI assistant | `/ask` |
| **Report** | Summary, PDF, Excel, bank summary | `/money/summary`, `/money/report` |

Share, saved farms, language, theme and account sit in one menu: a green panel that fills a phone, with log in and
sign up, the main places in large type, language and theme switches, search and the policies. The farm manager will later add its own places, so
the navigation is built from a list and not hard-coded.

### 4.2 Farm

- The 3D farm is the main thing on the screen. Its price and yearly profit or loss stay visible.
- Tapping a part of the shed, or its name in a list, opens **one** section in a sheet (phone) or side panel (laptop).
- A section shows the choices first; costs, tips and sources follow under "Show details".
- Camera, time, weather, landscape and photo tools move into one "View" menu.
- A phone that cannot run the 3D view gets a still drawing with the same section list. No setting depends on 3D.

### 4.3 Will it pay?

Opens with one sentence and one figure from the user's own result, for example "This farm loses ₹1,93,935 a year at
today's prices". Below it: what it costs, what it earns, what could go wrong. Each opens its full screen. A loss is
shown as plainly as a profit.

### 4.4 Everything else

| Screen | Design |
|---|---|
| Home | First screen: a small daylight 3D shed to turn and tap, with the start button always visible. A drawing shows first and stays on phones and computers that cannot run 3D well. Below: a worked example with real calculator output, what the bank gets, questions |
| Setup questions | One question per screen, drawn choices, large Back and Next, answers kept |
| Result | Shown only for a comparison or when no farm fits, as now |
| My farms (`/dashboard`) | Latest farm first, then the rest; start a new one |
| Sign-in and account | One plain form per screen; data download, feedback and delete stay |
| Loading screen | Asked for by the owner on 2026-12-22, after BizTrust's: three bird cards land on a pile, the Kukkut mark is stamped on, the name builds and a count runs to 100, then the panel closes to a line. On every full load of a public page. The count waits at 90 for the page behind, never past 4.5 s. A click or Escape skips it. Not shown with reduced motion, data saver or 2G |
| Admin, support, legal, 404 | Same content on the new components |

## 5. How it is built

### 5.1 Approach

New code goes in `src/app/`, beside the old code, on the `frontend-rebuild` branch. Routes switch to the new screens
one group at a time. The old files are deleted in the last part.

Two alternatives were rejected. Replacing screens on `main` would show users two styles for weeks. A separate app
would duplicate the setup and logic.

```
src/app/
  theme/     colours, type and spacing
  ui/        buttons, fields, sheets, tables, "verify" marks, source notes
  art/       bird, shed and equipment drawings
  shell/     navigation, menu, page frames
  screens/   home, start, farm, pay, loan, ask, report, farms, account, admin, legal
```

### 5.2 Rules

- New code may import `lib`, `services`, `hooks`, `context`, `types` and the 3D engine. It may not import old pages or
  components. A lint rule enforces this.
- Four logic files import UI code today: `farmPaths.ts` (steps), `farmSections.ts` (designer tabs), `viewMath.ts` (shed
  layout) and `useFarmWorkspace.ts` (toast). The step and tab lists move to `src/lib`. The other two keep their current
  imports, because the 3D engine stays and the toast is replaced by the new one.
- If an old component contains a calculation, it moves to `src/lib` with a test before the screen is rebuilt.
- Radix primitives stay for accessible dialogs, menus and tabs. The only new packages are the two Anek fonts. Packages
  used only by the old interface are removed at the end.

### 5.3 States every screen must handle

Loading, updating, failed with a retry, offline with the time of the saved figures, empty, and unfinished setup.
Failed figures are never shown as up to date. Typed values are not lost when figures arrive.

## 6. Parts

Each part gets its own plan and ends in a working branch that the owner looks at.

| Part | Contents | Done when |
|---|---|---|
| **1. Look and shell** | Theme, `ui/`, first drawings, navigation, and four trial screens at `/new`: home, the bird question, the farm and "Will it pay?" | The owner approves the look on a phone and a laptop, in English and Hindi, light and dark |
| **2. Plan** | Setup questions, result, guest farm, 3D farm and sections, pay, loan, ask, report | The farm journeys work for guest, demo and signed-in farms |
| **3. The rest** | Home, sign-in, my farms, account, admin, support, legal, 404 | Every route uses the new interface |
| **4. Switch over** | Delete the old interface and unused packages, full checks, docs | Section 8 passes and the owner approves the merge |

Nothing else is built until the look is approved in part 1.

## 7. Feature checklist

- **Setup:** bird, birds/money/income goals, loan question, place, land units, comparison, example farms, "no farm fits".
- **Farms:** guest farm kept on the device, save to account, demo, saved farms, open, delete, share link.
- **3D:** select and resize parts, keyboard shortcuts, undo and redo, camera views, time and weather, landscapes, quality
  levels, ray-traced photo, design compare.
- **Sections:** sheds and land, water, feed and calcium, chickens and health, manure and waste, climate, money.
- **Money:** cost, earnings, price and feed sliders, year plan with vaccines, batch log against the plan, loan, schemes,
  siting rules, risk, own prices.
- **Ask:** chat, sources, answered-by, rating, voice input, section questions, summary.
- **Report:** PDF, Hindi and Marathi print, Excel, bank summary.
- **Account:** email and Google sign-in, password reset, data download, feedback, account deletion, admin.
- **App:** three languages, dark mode, command palette, install prompt, offline figures, reload after a deploy, cookie
  and privacy pages, old-link redirects.
- **Trust:** every figure keeps its source and "verify" mark.

Part 2's plan checks this list against the code before any screen is replaced.

## 8. Testing

- Calculation, export, service and backend tests keep their expected figures. Only import paths may change.
- 48 test files import pages or components. Those tied to old markup are rewritten with the screen they cover; tests
  of the 3D engine stay.
- Browser tests are rewritten around journeys: guest, demo, signed-in, save to account, share link, old redirects,
  and phone layout.
- New checks: contrast in both modes, no sideways scrolling at 360 px in all three languages, keyboard use, and the farm
  settings working without 3D.
- The home page's JavaScript must be no larger than today's, measured before part 1 starts.
- `npm run ci`, `npm run test:e2e` and `npm run test:e2e:scene` pass before the merge.

## 9. Risks

| Risk | Answer |
|---|---|
| A small feature is lost | The checklist, checked against the code in part 2 |
| The new look also feels wrong | Approval on four real screens before the rest is built |
| 3D on the home page is slow on cheap phones | The drawing shows first and 3D loads after it, only on capable devices; if it still feels slow, phones keep the drawing |
| The branch drifts from `main` | Merge `main` into it at the start of each part; only fixes go to `main` meanwhile |
| Hindi and Marathi wording | Reuse existing text; new text is marked for a native reader |

## 10. After this

The farm manager has its direction agreed (2026-12-22) and gets its own spec: daily entries, vaccination calendar,
stock, alerts on the 3D farm, and workers who join by a one-time link and never receive money figures. It needs new
tables and API routes. This rebuild only leaves room for it in the navigation.
