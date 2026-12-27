---
date: 2026-12-27
status: approved by the owner 2026-12-27 (option A, warning for tight space), with the 3D view of section 7 added at their request
branch: land-and-houses
part of: docs/research/2026-12-27-farmer-scenarios.md, project 1 of 5
builds on: 2026-12-24-different-birds-per-shed-design.md
followed by: lease, buy or loan for land
---

# Land and houses

## 1. Outcome

The farm knows its land. A farmer can ask what fits, add several houses of different sizes, and gets a fair way to keep
more birds on the same land, with an honest word when more birds only lose more money.

**Success looks like:**
1. The project 1 sentences (section 8) are understood in English, Hindi, Marathi and Hinglish, without AI.
2. Setup, the farm screen and the guide give the same answer to "does it fit?".
3. Two broiler houses of different sizes can be on one farm, saved, shared, reported and used in the farm manager.
4. A farm with one kind of shed has exactly the figures it has today.
5. Nothing suggested has less space a bird than the official figure.

## 2. The farm's shape

Option A: today's shed groups are extended. `FarmConfig` gains:

- `land?: { areaSqm, lengthM?, widthM?, reservedSqm? }`. Absent means not known. With both sides, the area follows from
  them. `reservedSqm` is what the farmer keeps for crops, a road or a home.
- `id` and an optional `name` (at most 40 characters) on the open sheds and on every group in `others`. A group is now
  known by its `id`, not its bird. `others` holds at most 9, so a farm has at most 10 houses ("house" on screen means
  one group: sheds of one size and one bird).

Old farms and links have no ids: they get `h1` for the open sheds and `h2`, `h3`... in their saved order. The id stays with a
house when another is opened. `backend/validators/requestSchemas.js` drops unknown keys, so `savedConfig` and
`savedGroup` must name every new field. Farms are stored as JSON: **no database migration**.

## 3. Does it fit?

One rule, in `backend/services/poultry/landFit.js` and `src/lib/landFit.ts`, kept equal by a test like `flock`.

| Rule | Value | Source |
|---|---|---|
| Between sheds of the same kind of bird, at the sides and ends | 10 m | planner default; DAHD 2015 asks for 30 ft |
| Between sheds of different kinds | 100 ft (30.48 m) | DAHD 2015 |
| To the plot's edge, up to 5,000 birds on the farm | 5 m | planner default |
| To the plot's edge, above 5,000 birds | 10 m | CPCB, already in `poultry_siting_rules.csv` |

- Sheds stand in rows, all pointing one way; both directions are tried. The result has each shed's place, for the drawing.
- Only the area known: a square is assumed, and the screen says so and asks for the sides.
- `reservedSqm` is taken off the area; with sides known, off the end of the long side.
- The method can miss a cleverer arrangement, so the words are "we could not place them", never "impossible".
- Roads, stores and manure space are not counted unless reserved. This is said beside every "most birds" figure.

`mostBirds(land, bird, housing)` tries shed counts and lengths, not a search on birds: the edge distance changes at
5,000, so fit does not rise and fall smoothly. It returns the birds and what stops more: land, the 50,000 planner
ceiling, or 50 sheds. `layoutSheds`, `checkLand`, `/api/farm/plan`, bargaining and the welcome note all use it.

**Change to today's answers:** setup will show fewer birds on small plots. For 1 square acre of broilers in open sheds,
about 10,700 instead of 15,508.

## 4. Space for birds

A new part, "Space", beside Water, Manure and Climate:
- space a bird now, against the figure for this bird and shed, with its source;
- for broilers, TNAU's space by age: 0.5 sq ft to day 18, 1.1 sq ft from day 19 to 42. The planner's usual 1 sq ft
  (NABARD) stays, and both are shown;
- live weight on each square metre at sale, worked out from the farmer's sale weight, with no limit claimed, because no
  official Indian limit is in the sources;
- land used, and the most birds the land holds for each kind of bird that suits.

**Tighter than the official figure** is allowed by hand, down to today's 0.4 limit, and never offered. The result carries
`flock.crowding: { sqftPerBird, normSqftPerBird } | null`. A warning shows on the farm, in the Space part, the PDF, the
Excel file, the printed report and the bank summary, and the guide says it after the change: more heat, disease and deaths are likely, and **the
figures do not count them**. No death rate is given, because none is sourced.

## 5. The bargain when birds do not fit

At most three choices, each a farm from the calculator with cost to start, result a month and land used, in this order:
1. the most that fit as the farm is, and what stops the rest;
2. other shed sizes: longer (to 150 m), or wider where the shed allows it (open sheds stay at the recommended 7.6 m);
3. other housing: cages for layers, a controlled shed for broilers and layers in cages;
4. more batches, only for meat birds, and only when the farmer's cleaning days are above the usual ones.

A choice that keeps no more birds than the one before it is left out. When a larger farm loses more, that is said first.
When none is enough, the guide says how much land is short. Leasing and buying are project 2.

## 6. Houses

- Actions join `shared/farm-actions.json`: `landArea`, `landLength`, `landWidth`, `landReserved`, `addHouse` (a bird, the
  open shed's size, opened at once), `openHouse`, `removeHouse`, `houseName`. All but `openHouse` are steps of undo.
  `addBirds`, `openBirds` and `removeBirds` stay for what the guide already understands; with several houses of one
  bird the guide asks which.
- The last house cannot be removed. A new house that does not fit is still added, and the farm says it does not fit.
- **Figures:** each house keeps its own calculation and prices, as groups do now. Schemes are checked on all birds of
  the open house's kind together, because an order's unit is a flock and not a building. With one house nothing changes.
- **Farm manager:** sheds are numbered through all houses of one bird, in the order of their ids, so opening another
  house never renames a shed. Expected deaths and days come from the house a shed belongs to.

## 7. Screens

- **Land part:** area in acres, guntha, hectares or sq ft, the two sides, the reserved part, and a plan from above to
  scale: plot, edge, each shed with its house's name. It is an SVG with a text list for screen readers.
- **House switch:** replaces the row of birds; name, bird, sheds and birds, plus "Add a house". On a phone it scrolls
  sideways.
- **3D shows all of it** (owner, 2026-12-27):
  - *Land:* with land known, the plot's edge, the strip kept free, the reserved ground and every shed in its place, each
    house with its name to tap. The open house's first shed is drawn in full, the rest as light buildings. Sheds that do
    not fit are not drawn; a line says how many. Without land the view stays as it is now.
  - *Space for birds:* with the Space part open, the floor of the open shed is marked with one square for each bird at its
    present space, and beside it the official square to the same scale, both with their figure in words. For broilers the
    TNAU ages can be chosen. Tight space is told by words and a pattern, not by colour alone.
  - *How full:* land used, free and short, in words over the view.
- **Setup:** the land given on `/start` is kept on the farm. The welcome note follows the farm as it is edited.
- **Reports:** a land line and a line for each house.
- All words in English, Hindi and Marathi, marked for native review. Existing components and tokens are used; targets of
  44 px; no information by colour alone.

## 8. The guide

`say()` gains one answer, `tell`: a fact that changes nothing, with an optional offer of actions.

| Said | Answer |
|---|---|
| "how many chickens can I fit in this shed", "in 30 by 100 feet" | `tell`: birds for the farm's bird; feet or metres must be said, else it asks |
| "how many birds on 2 acres", "mere paas 5 acre hai, kitni murgi", "मेरे पास 2 एकड़ जमीन है, कितने शेड" | `tell`: birds, sheds, result; offers to set the land and build it |
| "I have 100 acres" | `do`: sets the land, says the most it holds and what stops more |
| "100 acres, I want more profit, add more farms" | `offer`: sets the talk's land, compares birds by profit, at most three; says land is not the limit |
| "add another house of 5,000 birds", "a second broiler shed 40 metres long" | `do`: `addHouse`, then its size |
| "fill my land with sheds" | `offer`: the section 5 choices; a loss is said first |
| "I do not have enough land" | `tell`: how much is short, then the section 5 choices |

"Add 3 more sheds" keeps its meaning: three more of the open house. The other sentences of the catalogue stay as they
are until their project.

## 9. Security

- New fields are checked on the server: finite numbers within limits (up to 500 acres, as `/start`), at most 10 houses,
  ids of 1-8 letters and digits and unique, names trimmed to 40 characters without control characters.
- `/calculate`, `/plan`, `/say` and `/bargain` are public: at most 500 sheds are placed and the search has a fixed
  ceiling. Target: under 200 ms for the worst case on this laptop, held by a test.
- A name is the farmer's text: shown as text only, never sent to the model, and in Excel never read as a formula.
- Share links and device storage go through `normalizeFarmConfig`. Ownership checks on saved farms are unchanged, tested.

## 10. Testing

- Golden test **written first**, on today's code: full results of about 20 one-house and mixed farms, unchanged after.
- `landFit` both versions equal; edges at 5,000 and 5,001 birds; long, narrow and too small plots; no overlaps.
- Old saved farms, links, guest farms; two houses of one bird through save, share, risk, reports and the farm manager.
- The section 8 sentences join `datasets/eval/farm-orders.json` in four languages, with near misses ("2 acres flooded").
- Playwright on a phone and a laptop: set land, add a house, tight space warning, undo, reload.
- `npm run ci`, `npm run test:e2e`, `npm run test:e2e:scene`, and `eval:orders`.

## 11. Not in this work

Lease, purchase and land loans; crops, manure and irrigation; several plots; building in stages; cage levels; roads and
stores drawn; land permission rules; the misread "loan of 10 lakh" (project 3).
