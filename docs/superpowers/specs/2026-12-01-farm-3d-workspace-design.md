---
date: 2026-12-01
status: approved in conversation (parts 1-5); awaiting written-spec review
extends: docs/superpowers/specs/2026-11-29-farmer-first-redesign-design.md
---

# The 3D farm workspace: questions, then your farm in 3D

## 1. Why

After the setup questions (`/start`), a farmer should see a ready-made farm **in 3D**. They should change it in plain sections placed around the model, and find money and AI in one place at the top.

Today the 3D designer (`/farm/design`) and the sections (`/farm`, `/start/farm`) are separate screens. The sections have no 3D at all before sign-in.

A farmer who gives both a bird count and an income goal should get an honest answer and a way to reach the goal.

**Success looks like:**
- A first-time visitor goes from the questions to an editable 3D farm with no account and no dimension typed.
- Changing a control (for example shed length) updates the model and the figures on the same screen.
- Every figure still comes from the calculator with its source, and screens, PDF and Excel still agree to the rupee.

## 2. Decisions (owner, 2026-12-01)

| # | Question | Decision |
|---|---|---|
| D1 | Birds and income both given | Keep the bird count and show the honest income. When it falls short, show the birds needed and the same-bird options that change the result, each with its income and a "Use this" button. |
| D2 | 3D before an account | Yes. Visitors get the full 3D farm, kept on their device, and "Save to my account" moves it to their account. |
| D3 | Layout | **A**: section list on the left, 3D in the middle, the open section's controls and details on the right. On a phone the 3D view is on top with section chips and the panel below. |
| D4 | Controls per section | Mapping in section 5. State and district sit under **Climate**. Water and Manure are information-only for now. |
| D5 | Money and AI | A **tab bar** across the top: Farm · Cost · Earnings · Loan & schemes · Risk · Ask AI · Report. Each tab apart from Farm is a full page under the bar. |
| D6 | After the questions | Straight into the 3D farm. A welcome note over the model replaces the summary screen. The two-plan comparison and "no farm fits" keep their own screen. |
| D7 | Approach | Build on the existing farm pages and provider (Plans 4-5); no rewrite. |

## 3. Screens and addresses

| Address | Shows | Account |
|---|---|---|
| `/start` | Setup questions (unchanged) | none |
| `/start/result` | Only the two-plan comparison and "no farm fits". A single suggested farm goes straight to `/start/farm`. | none |
| `/start/farm`, `/start/farm/:section`, `/start/farm/money/:step`, `/start/farm/ask` | The farm screen with the **guest farm** | none |
| `/farm/...` (same sub-paths) | The farm screen with the signed-in farmer's own farm | needed |
| `/demo/...` (same sub-paths) | The farm screen with the sample farm, nothing kept | none |

**Sub-paths** (relative to the base):
- `''` is the Farm tab with no section chosen. On a laptop it opens Sheds & land; on a phone it shows the 3D view with the chips.
- `:section` is the Farm tab with that section's panel open.
- `money/:step` is a money tab.
- `ask` is the Ask AI tab.

**Old addresses:**
- `/farm/design` goes to `/farm/sheds`.
- `/farm/sheds/site` goes to `/farm/sheds` (the siting rules are now part of that panel).
- `/farm/:uuid` keeps opening a saved farm.
- `/visualizer` keeps redirecting.

The three bases share one route tree and one `FarmWorkspaceProvider`, with the base passed down. This is the pattern Plan 5 built.

## 4. The farm screen

### 4.1 Tab bar (every tab)

The bar shows:
- the farm's name, with a link to the Farm tab;
- the headline figures: project cost, monthly profit or loss, and own money after the loan;
- the calculation status ("Up to date" or "Updating…");
- the tabs: **Farm · Cost · Earnings · Loan & schemes · Risk · Ask AI · Report**;
- Share, Saved setups (signed in), "Save to my account" (guest), and the account menu.

On a phone, the tabs scroll sideways and the headline figures shrink to cost and monthly profit. The money tabs reuse today's step screens (`StepViews`) unchanged. Ask AI is the existing assistant, given the whole farm as context.

### 4.2 Farm tab: three columns (laptop)

**Left: section list.** The order is Sheds & land, Chickens & health, Feed & calcium, Water, Climate, Manure & waste, then Money (a link to the Cost tab). Each entry shows its headline figure, and the open section is highlighted.

**Middle: the 3D view** (the existing `MiddlePanel`), which fills the column.
- Opening a section brings its part of the model into focus with the scene's existing camera views (whole farm, top, inside, feeding, entry, walls, fans):
  - Sheds: the whole farm
  - Chickens: inside, with the flock
  - Feed: the feeding view
  - Water: inside (no separate drinker view exists; adding one is out of scope)
  - Climate: the fans view
  - Manure: inside, showing the litter floor
- Clicking a part of the model opens its section at the matching group (the existing part-to-tab link). For example, the roof opens Sheds & land at Build.

**Right: the section panel**, top to bottom:
1. **In short:** one sentence from the farm's figures (as today).
2. **Controls in groups:** section 5. Edits update the model at once and recalculate the figures (existing auto-recalculation).
3. **What you need:** quantities.
4. **Cost for this section:** "₹X of your ₹Y".
5. **How to do it** and **Sources**: collapsed.
6. **Ask AI about this:** section context, three suggested questions.

### 4.3 Phone

From top to bottom: the tab bar, the 3D view (about 40 % of the screen height), section chips, then the open panel, which scrolls.
- The 3D view stays in place while the panel scrolls.
- Tap targets are at least 44 px, and there is no sideways scroll except in the tab and chip rows.

## 5. Sections and their controls

| Section | Control groups | 3D focus |
|---|---|---|
| Sheds & land | **Size:** length, width, eaves height, ridge height, number of sheds. **Build:** shed type, roof, frame, roof sheet, side walls, entry. **Land:** land size. **Site rules:** the siting checklist (today's Site screen). | whole farm |
| Chickens & health | Bird type, flock size or stocking density, cage tiers (layers), own farm or contract | flock and cages |
| Feed & calcium | Feeding system | feeding view |
| Water | none (information only) | inside |
| Climate | State, district | fans view |
| Manure & waste | none (information only) | inside (litter floor) |
| Money | none (link to the Cost tab) | (none) |

**What carries over from the designer:**
- The controls come from today's `DesignSidebar` groups (Size, Shed, Birds, Location), split per section.
- Undo and redo (`editHistory`), the drag handles and keyboard keys (G and S) on the model, and the clamping of sizes and shed count (1-50) work exactly as before.
- The Location group's "Use recommended" preset remains available in Sheds & land.

## 6. The guest farm (`/start/farm`)

**Start:** when the planner returns one farm, the app saves a **guest farm** on the device under its own key (`farm.guest.v1`, separate from the signed-in draft `farm.draft.v2`). It holds:
- the setup;
- the loan answer (a 0 % loan share when the answer was "no" or the farm is backyard, as Plan 5 decided);
- the planner's prices;
- the income goal and bird count, if both were given (for section 7).

It then opens `/start/farm`. A welcome note over the model reads, for example, "This is your suggested farm: 2 sheds, 1,000 birds", with Close.

**Editing:** the guest farm is saved on change, with the same 300 ms delay and the same save when leaving the page (Plan 5). It survives a reload.

**Re-answering:** answering the questions again replaces the guest farm. If it was edited after the questions, the app first asks "Replace your current farm?".

**Save to my account:**
- **Signed in:** the guest farm, with its prices and loan terms, becomes the hand-off. `/farm` opens with it, and the guest farm is cleared.
- **Not signed in:** the sign-in or sign-up box opens, keeps the destination (Plan 5's fix), and returns the farmer to `/farm` with the farm.

**What needs an account:**
- **No account needed:** the Farm tab, the money tabs, and the PDF and Excel report.
- **Needs an account:** Ask AI (the tab and each section's button show a sign-in prompt), Saved setups, and saving.

The demo is unchanged and keeps nothing. Storage blocked (a private window): the guest farm lives for the visit only, and saving still works through the hand-off.

## 7. Birds plus income (D1)

**When this applies:** the farmer gave a bird count **and** a monthly income goal, and the planned farm's monthly profit is below the goal.

**What the server works out:** `POST /api/farm/plan` gains an `incomeOptions` block, built in `backend/services/poultry/planner.js` with the existing calculator, so every figure is sourced:
- `birdsNeeded`: the smallest bird count of the **current** setup that reaches the goal, found with the planner's existing search. It is `null` when no size up to the maximum reaches it.
- `sameBirds`: the farm recalculated with the **same bird count**, changing one thing at a time:
  - **bird type:** broiler, layer-cage, desi;
  - **farming model:** independent or contract (broiler only);
  - **housing:** open-sided or environment-controlled.

  Each entry holds `{ change, value, monthlyProfitInr, projectCostInr, ownMoneyInr, meetsGoal }`.
- An entry is included only when it is valid for those birds (within the planner's limits for that bird and housing) and differs from the current setup.
- Entries are sorted with the ones that reach the goal first, then by monthly profit.

**What the farmer sees:** a **"Your income goal"** card, in the welcome note and at the top of Chickens & health:
- the honest current income, and the shortfall;
- the birds needed, or "no size reaches it at today's prices";
- the same-bird options, each with **Use this**, which applies that one change to the farm so the 3D view, sections and tabs all update;
- when no option reaches the goal, a plain statement with the best option first.

**Where the goal is kept:** in the guest farm, and on save it is carried into the account's farm (stored with the draft). On a saved farm without a known goal, the card does not appear.

## 8. Errors

- **Unfinished shed** (no district or size): the Farm tab opens the section with the missing items highlighted, and the money tabs show "finish your shed first" (today's message).
- **Calculation or network failure:** the 3D view and edits keep working. Figures show "Could not work this out" with Retry. Never a blank screen.
- **3D cannot render** (no WebGL): the middle column shows a plain drawing with the farm's measurements, and the controls and figures still work.
- **Income options fail:** the card shows Retry, and the farm is unaffected.
- **Storage blocked:** as in section 6.

## 9. Testing

**Unit and component:**
- each section panel's control groups;
- the guest farm: start, reload, replace prompt, save signed in and signed out;
- the tab bar and phone chips;
- the route redirects (`/farm/design`, `/farm/sheds/site`).

**Planner:** `incomeOptions` on every combination: below goal, meets goal, nothing reaches it, invalid bird limits, backyard, layer cages.

**E2E (phone):** questions → 3D farm → change shed length → cost in the tab bar updates → Earnings tab → back to Farm → "Use this" on an income option. The 3D scene specs move to the new screen.

**i18n:** every new string in English, Hindi and Marathi; the existing missing-key test covers them.

## 10. Order of work

Each plan ships on its own:

1. **Plan 6: the farm screen.** Tab bar, three columns, section panels with split controls, the phone layout, on `/farm` and `/demo`. Retires `/farm/design` and `/farm/sheds/site` (redirects). Migrates the e2e and 3D specs.
2. **Plan 7: the guest farm.** `/start/farm` on the farm screen, straight from the questions, the welcome note, the replace prompt, and save to account. `/start/result` shrinks to the comparison and "no farm fits".
3. **Plan 8: birds plus income.** `incomeOptions` in the planner and route, the "Your income goal" card, "Use this", and carrying the goal through save.

## 11. Out of scope

- Controls for Water (drinker type) and Manure.
- New 3D models for drinkers or tanks beyond what the scene already draws.
- Changing the money screens' contents.
- The printable report.
- The deferred Plan 5 minors (manifest shortcuts, demo sign-in links), unless a plan touches the same code.
