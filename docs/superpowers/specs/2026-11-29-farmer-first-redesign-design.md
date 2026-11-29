---
date: 2026-11-29
status: approved by owner 2026-11-30
branch: farmer-first-redesign
---

# Farmer-first redesign: setup questions, suggested farm, care sections

## 1. Why

Kukkut today asks a farmer for shed dimensions and walks them through seven finance-shaped steps
(Design → Site & rules → Cost → Earnings → Loan → Risk → Report). Farmers think in "I want 100 birds",
"I have Rs 5 lakh" or "I want Rs 30,000 a month", not in metres and stocking density. They also need
practical answers the app does not give today: how much water, which drinkers, what feed and calcium,
what to do with manure, and what each part costs.

**Goal:** a farmer with low digital literacy answers a few plain questions and gets a complete, sourced
farm plan, organised into sections they can read on a phone. Everything the current app does
(calculator, schemes, loan, risk, PDF/Excel report, sources, "verify" marks) is kept.

**Success looks like:** a first-time user reaches a suggested farm in under 2 minutes without typing a
dimension; every figure shown still traces to a source or carries a "verify" mark; screens, PDF and
Excel agree to the rupee.

## 2. Scope

In scope:
1. Setup wizard (replaces `/estimate` as the entry point).
2. Goal solver: birds, budget (with loan answer), income goal, land size, in any combination.
3. "Your suggested farm" results screen, including number of sheds.
4. Section home and seven sections, each with its own cost breakdown.
5. "Ask AI about this" on every section.
6. New sourced norms data.

Out of scope (decided 2026-11-29): daily flock log, mortality tracking over time, alerts and
notifications, crop or field-irrigation advice. "Irrigation" in the request means the birds' drinking
water. Revisit the daily log after showing the app to 5-10 real farmers.

## 3. Setup wizard

Route `/start` (`/estimate` redirects here; the landing page's main button links here). No account.
One question per screen, large tap targets, a progress bar, Back on every screen, English/Hindi/Marathi.
Answers are kept in local storage as the user goes (wrapped in try/catch; the wizard works without it).

| # | Screen | Input |
|---|---|---|
| 1 | What do you want to raise? | Picture cards: Eggs (layer), Meat (broiler), Desi/backyard (improved desi) |
| 2 | Tell us what you know | Three optional fields side by side, each with quick-pick chips and a number box: **Birds** (100, 500, 1,000, 5,000, 10,000), **Money to invest** (Rs 1 L, 5 L, 10 L, 25 L), **Monthly income wanted** (Rs 10k, 25k, 50k, 1 L). A "Not sure, show me examples" button. |
| 2a | Will you take a bank loan? | Only if Money was given. Yes / No / Not sure. No default. |
| 3 | Where is your farm? | State, then district (existing lists). |
| 4 | Land size (optional) | Acres, guntha, or length x width in metres. "Skip, I don't know yet" button. |

Defaults (changeable later in the matching section, not asked up front): shed type open-sided; own
farm (not contract); feeding system and prices from current defaults with their sources.

## 4. Goal solver

New pure module `backend/services/poultry/planner.js`, exposed as `POST /api/farm/plan` (validated
like `/api/farm/calculate`). It never guesses: it calls the existing calculator at candidate flock sizes
and picks the size that satisfies the inputs, so every figure matches the calculator, report and Excel.

Definitions used by the solver:
- **Own money needed** = project cost (capital + first-batch working capital) when loan = No;
  = project cost minus loan minus subsidy when loan = Yes, using the existing loan (up to 90%) and
  scheme rules.
- **Monthly income** = calculator annual profit / 12 (profit, not revenue; the screen says so).
- **Land needed** = sheds' footprint plus gaps (section 5).

Search: integer bird counts from the bird type's minimum to a ceiling (the largest size the norms and
scheme data cover). Cost rises with flock size, so budget uses a binary search; profit can be negative
and jumps at scheme thresholds, so income uses a scan over candidate sizes. The solver returns the
chosen plan, the limiting input, and a plain-language reason.

### Input combinations and expected behaviour (each is an automated test)

| Farmer gives | Result |
|---|---|
| Nothing | Three example farms (small / medium / commercial) for the bird type and district; user picks one |
| Birds only | Plan for that flock |
| Money only | Largest flock whose own-money-needed fits |
| Income only | Smallest flock reaching the income; if none can, say why |
| Birds + money | Check affordability; if short: "Rs 5 L covers 600 birds, not 1,000" |
| Birds + income | Check income; if short: "1,000 birds earn about Rs 12k/month; Rs 30k needs about 2,500" |
| Money + income | Flock meeting both, or name the one that blocks it |
| All three | Check all; name the limiting input |
| Loan = Not sure | Return two plans (with and without loan), shown side by side |
| Land given (any row) | Cap by land; if the land limits the plan, say so and show land needed |
| Money below the smallest farm's cost | Say the minimum needed; offer the smallest farm |
| Setup loses money at current prices | Income goal is unreachable at any size; say so and show what would have to change (break-even price, contract farming). Never suggest a bigger loss-making farm. |
| Very small flock (backyard range) | Plan it as backyard; skip loan, scheme and CPCB screens with a one-line reason |
| Above 5,000 birds | Existing CPCB consent rule applies and is shown |
| District without climate/price data | Use state values, marked "state average" |
| Invalid input (zero, negative, text) | Field-level message; the solver is not called |

(Example figures in this table are illustrative wording, not results.)

## 5. Suggested farm and shed count

Results screen `/start/result`, grouped cards:

| Card | Content |
|---|---|
| Sheds | Number of sheds, length x width each, floor area, shed type, top-down sketch |
| Birds | Birds per shed, total, batches per year |
| Land (if given) | Used vs available, fit tick or cross, what to change |
| Climate | Hot months (existing heat-stress data), shed orientation advice |
| Money | Total cost, own money, monthly profit or loss, payback; "See full breakdown" |
| Your goal (if given) | Reached, or the plain reason why not |

A single primary button: "Open my farm" → section home. "Save to my account" behaves like today's
"Save and refine" (same project, nothing retyped).

### Shed sizing rules (sources)

1. Floor area = birds x space per bird (`floorAreaFor`, existing, sourced).
2. **Width.** TNAU housing: open-sided sheds in the tropics no wider than 22-25 ft (about 7.6 m);
   wider needs ridge ventilation; environment-controlled sheds may be 40 ft or more. The app's current
   `openShedMaxWidth` is 12 m. **Decided 2026-11-29:** the planner suggests open-sided sheds at most
   7.6 m wide (new limit `openShedRecommendedWidth`, TNAU). The 3D designer still accepts up to 12 m
   (the existing hard limit, so saved projects keep working) but shows a warning between 7.6 and
   12 m unless ridge ventilation is selected. Small farms use a narrower width so the shed is not a
   square.
3. **Length / number of sheds.** TNAU states the length "can be of any extent", decided by birds and
   land. So:
   - Land known: shed length is capped by the plot's long side minus setbacks; more sheds are added
     side by side when one does not fit.
   - Land unknown: one shed per bird group up to a **planner default maximum length of 60 m
     (about 200 ft)**; longer is split into equal sheds. The farmer can edit it. It is labelled
     "planner default, not an official norm" and shown with the verify mark. Reason for 60 m: keeps
     one shed manageable for a small team and keeps cross-ventilation even along the shed; it is a
     judgement, not a sourced figure.
   - Layers reared from day-old: separate brooder, grower and layer sheds per TNAU layout guidance,
     with TNAU's distances (chick to grower 50-100 ft; grower to layer at least 100 m) used in the
     land check.
4. **Gap between same-type sheds.** No source found in the bundled documents. Open item (section 9);
   until sourced, a planner default with the verify mark.
5. **Orientation.** DAHD Biosecurity Guidelines 2015: long axis North-South in cold regions, East-West
   in hot and humid regions. Shown on the Climate card.

Land units: 1 acre = 4,046.86 m²; 1 guntha = 101.17 m².

## 6. Section home and sections

Route `/farm/:projectId` (signed in) and `/start/farm` (unsaved, local). Home is a grid of cards, each
with one headline figure: **Sheds & land**, **Water**, **Feed & calcium**, **Chickens & health**,
**Manure & waste**, **Climate**, **Money**.

Every section page uses one template component (`SectionPage`):
1. In short: one sentence built from the farm's figures.
2. What you need: quantities for this farm.
3. Cost for this section: line items, and "Rs X of your Rs Y total".
4. How to do it: tips; hard words behind "?".
5. Sources, under "Show details".
6. Ask AI about this.

| Section | What you need | Cost lines (from `costModel.js`) |
|---|---|---|
| Sheds & land | Sheds, size, layout on land; "Customise shed" opens the existing 3D designer | Civil works, side walls, fencing, equipment |
| Water | Litres/day normal and peak summer, per shed; drinker type and count; tank size; water quality checks | Water supply |
| Feed & calcium | Feed by stage, kg/month, feeder count, store size; layers: calcium and shell grit | Feed (working capital) |
| Chickens & health | Breed, chick cost, vaccination schedule (TNAU), normal mortality and when to worry, biosecurity | Chicks, vaccines |
| Manure & waste | kg/week (existing norm), composting, sale income | Income line, not a cost |
| Climate | Hot months, cooling, orientation, lighting | Electrical |
| Money | Full breakdown; existing Earnings, Loan & schemes, Risk, Report screens move here | Labour, total, everything |

**Rule:** section costs sum exactly to the calculator's project cost. Equipment stays one line under
Sheds unless sourced per-item prices for feeders and drinkers are found; it is not split by guesswork.
A test enforces the sum on every input combination in section 4.

The current seven-step workspace is retired as navigation; its screens are reused inside sections.

## 7. Ask AI about this

Each section has a button that opens the existing assistant with the section id and the farm's
figures as context, plus three suggested questions per section (e.g. Water: "How much water do my
birds need in May?"). Same rules as today: answers only from cited documents and the project's own
numbers; "what if" goes to the calculator. The button states that answers take about a minute.

## 8. Data additions (`shared/poultry-norms.json`)

Every new figure has `source` and `verified`.

| Figure | Value | Source | verified |
|---|---|---|---|
| Layer drinkers | 2 x 18-inch plastic waterers per 100 birds | TNAU layer management (bundled) | true |
| Broiler waterer space | 1.5 cm/bird to 18 days; 3 cm/bird 19-42 days | TNAU broiler management (bundled) | true |
| Broiler feeder space | 3 cm/bird to 18 days; 6-7 cm 19-42 days | TNAU broiler management (bundled) | true |
| Nipple drinkers, caged layers | 1 per cage of 3 layers | TNAU equipment (bundled) | true |
| Bell drinkers / hanging feeders count | 1.3 x circumference / space per bird | TNAU equipment (bundled) | true |
| Open-shed width | max 22-25 ft without ridge ventilation | TNAU housing (bundled) | true |
| Shed orientation | by climate zone | DAHD biosecurity 2015 (bundled) | true |
| Water, laying hens | about 250 L per 1,000 birds/day (range 180-320) at 21°C | Ontario OMAFRA, Water requirements of livestock (2023) | false: non-Indian source |
| Water, broilers | by week, at 21°C and 32°C | Ontario OMAFRA (2023) | false: non-Indian source |
| Hot-weather water increase | +30-50% above 32°C vs 21°C | Ontario OMAFRA (2023) | false |
| Layer feed calcium | **open item** | IS 1374:2024 (BIS, Chicken feeds) to be read | n/a |
| Gap between same-type sheds | **open item** | none found | n/a |
| Open-shed recommended width | 7.6 m (`poultry-limits.json`) | TNAU housing (bundled) | true |
| Max shed length (no land given) | 60 m, editable | none: planner default, labelled as such | false |

The water figures were read from search-result summaries on 2026-11-29; the plan's first task reads
the OMAFRA document itself and records the exact table before they enter the data file.

## 9. Open items (resolve in the plan's first task; never fill from memory)

1. Layer calcium (% in feed and shell grit guidance): read IS 1374:2024, or ICAR/TNAU nutrition pages
   (the TNAU host refused connections on 2026-11-29; the IS 1374:2007 PDF was downloaded but its text
   could not be extracted without a PDF tool). Until sourced, the Feed section names shell grit
   (TNAU equipment page) without a number.
2. Gap between sheds of the same type: search state animal-husbandry / NABARD layouts.
3. An Indian source for water intake to replace or confirm the Ontario figures.
Resolved 2026-11-29 (owner delegated the call): width handling (section 5.2) and the 60 m default
length (section 5.3).

## 10. Architecture and files

- `backend/services/poultry/planner.js` (new): goal solver, shed sizing, land fit. Pure functions.
- `POST /api/farm/plan` (new route), same validation and rate limits as calculate.
- `backend/services/poultry/sections.js` (new): maps calculator output to per-section quantities and
  costs.
- `src/pages/Start.tsx`, `src/components/start/*` (new): wizard screens and results.
- `src/components/sections/SectionPage.tsx` + one content file per section (new).
- `src/components/workspace/*`: existing step views reused inside Money and Sheds.
- `src/i18n/messages.ts`: all new strings in en/hi/mr.
- `shared/poultry-norms.json`, `shared/poultry-limits.json`: new figures (section 8).
- Frontend mirrors of any backend arithmetic get a parity test, as `flock.ts` does today.

## 11. Error handling

- Solver failure or network error: keep the answers, show "Could not work this out, try again" with a
  retry; never a blank screen.
- Unreachable goal: an explanation, not an error.
- Missing district data: fall back to state values, labelled.
- Assistant slow or down: existing behaviour (message plus retry).

## 12. Testing

- Unit: planner on every row of the section 4 table; shed sizing (width caps, land fit, unit
  conversions, layer age-group sheds); section-cost sum equals project cost.
- Parity: frontend and backend shed and flock maths agree.
- Component: wizard navigation, Back, optional fields, loan question shown only with money, skip land.
- E2E (Playwright, phone viewport): 100 layers → suggested farm → Water section → Ask AI button
  visible; money-only flow with loan "Not sure" shows two plans.
- i18n: no missing keys in hi/mr.

## 13. Order of work

1. Open items and norms data.
2. Planner and `/api/farm/plan` with the combination tests.
3. Wizard and results screen.
4. Section home, template and the seven sections with costs.
5. Ask AI per section.
6. Move the existing step screens into Money/Sheds; redirect `/estimate`.
7. PDF/Excel: add the section breakdown.
8. Update PRODUCT.md.
