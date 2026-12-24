---
date: 2026-12-23
status: approved by the owner 2026-12-23
branch: frontend-rebuild
part of: 2026-12-22-frontend-rebuild-design.md, part 2 (the farm screen)
followed by: different birds in different sheds, then the farm manager (one spec each)
mock-up: https://claude.ai/artifact/4ntmqpHPyoGYYjdkDYSnmM (option A)
---

# The farm screen, with Asha as a second pair of hands

"Asha" below means the chosen guide, Asha or Ravi.

## 1. Outcome

A farmer changes the farm by tapping or by talking, and sees the shed and the money change at once. A farmer who only
knows the goal ("I want to earn ₹20,000 a month") is led back from it to farms that reach it, and can bargain.

**Success looks like:**
1. The shed fills the farm screen on a phone and a laptop. The yearly result and the building cost are always in sight.
2. Every setting of the farm can be changed by hand and by voice, with the same result and the same limits.
3. One Undo takes back the last change, however it was made, prices included.
4. The request set in section 7 passes in English, Hindi, Marathi and Hinglish.
5. No calculated figure differs from today's for the same farm.

## 2. What is wrong today (checked 2026-12-23)

| Fault | Seen in |
|---|---|
| The section list, 3D view, 400 px panel, six tabs and about ten 3D tools show at once; on a phone the shed gets 40% of the height | `src/pages/farm/FarmWorkspace.tsx`, `src/components/farm/MiddlePanel.tsx` |
| "Make the shed 20 metres long" is read as 20 birds, also in Hindi and Marathi | `readWish` in `backend/services/bargain.js` |
| "Add one more shed" is read as 25% more birds | same |
| "Add 500 layers" to a broiler farm gives 527 broilers; "500 broilers and 500 layers" gives only layers | same |
| "I want to earn 20000 a month" is not understood without a rupee sign or "lakh" | same |
| Longer, wider, higher, side walls, frame and entry are not understood | same |
| Asha never acts at once: every order needs a second yes | `src/components/assistant/useVoiceGuide.ts` |
| Two separate undos. The 3D view's leaves out prices and loan terms | `useEditHistory.ts` (used in `useSceneController.ts`), `useVoiceGuide.ts` |

## 3. Scope

**In:** the farm screen, the four places, the list of actions, one undo, orders and goals by voice or typing, starting
and switching farms.

**Not in:**
- Different birds in different sheds. Its own spec, next. Until then Asha says it is not possible yet and offers to
  compare the two birds. She never offers different birds in sections or levels of one shed.
- Extra water or feed lines. Their number is worked out from the birds. Asha says how many are needed and can change
  the feeding system.
- The farm manager.
- Changes to the calculator, prices or norms.
- Drawing every shed in 3D. The view draws one shed, as now; with more than one, a label on it says how many ("3 sheds
  like this"). Drawing them all comes with different birds in different sheds.

## 4. The screen

- **Shed:** fills the space between the header and the controls.
- **Money card,** top left: loss or profit a year, the cost to build and start, and the change since the farm was
  opened. It opens "Will it pay?".
- **Controls under the shed:** Birds and Length with large − and + buttons, then the other parts.
- **Parts and sections:** Size, Shed, Roof, Frame, Roof sheet, Side walls, Entry, Birds, Feeding, Water, Manure,
  Climate. One opens at a time: beside the shed on a laptop, under it on a phone (at most 42% of the height). Choices
  come first; needs, costs, tips and sources follow under "Show details". The part can also be tapped on the shed.
- **View menu:** camera views, zoom, time, weather, landscape, quality, photo, keyboard help.
- **Undo and Redo** sit beside the View menu.
- **Asha** stays the small button at the bottom right that opens a narrow window. There is no chat window and no list of
  past messages: one line is heard, one is said.
- **Places:** Farm, Will it pay?, Loan, Report. A bottom bar on a phone, in the header on a laptop. The old "Ask" entry
  in `places.ts` goes. Addresses do not change.
- **Without 3D:** a still drawing takes the shed's place and every control still works.

The trial at `/new/farm` (`src/app/screens/farm/`) is the starting point. The screen replaces the one at `/farm`, `/demo`
and `/start/farm`. The welcome note, save state, save to account, demo banner, share and saved farms are kept.

## 5. How it is built

### 5.1 One list of actions

`shared/farm-actions.json` names every action, the setting it changes, its unit and its kind. Limits stay in
`shared/poultry-limits.json`.

| Group | Actions |
|---|---|
| Set or step | length, width, eaves height, ridge height, number of sheds, number of birds, floor space a bird |
| Choose | bird, shed type, farming model, roof shape, roof sheet, frame, side walls, entry, feeding |
| Price or rate | every price and rate that can be edited on the Earnings page |
| Place and loan | state, district, applicant category, the loan terms that can be edited on the Loan page |
| Look | camera view, open a part, open a place |
| Farm | undo, redo, save, start another, open a saved one |

`src/lib/farmActions.ts` has one pure function, `applyActions(farm, actions)`. It returns the next farm, or the reason an
action is refused. It uses the existing rules (`resizePatch`, `optionPatch`, `isOptionLocked`, `lengthForBirds`).
**Buttons, 3D grips and Asha all change the farm through it.** A test checks that every setting of a farm has an action,
so a new setting cannot be added without one.

### 5.2 Understanding what was said

`POST /api/farm/say` takes the words, the farm, the land and the talk so far (5.4). It uses rules only: no account and no AI.
It answers with one of:

| Answer | Meaning | Asha |
|---|---|---|
| `do` | A list of actions | Does them, says the result, offers Undo |
| `offer` | Up to three farms from the calculator | Shows them one at a time on the shed; nothing changes before a yes |
| `ask` | One question with its possible answers | Asks it |
| `unclear` | The rules cannot read it | See below |

- New `backend/services/orders.js` reads orders. `bargain.js` keeps finding farms for goals.
- A number counts only with its unit or its thing: metres and feet are sizes, birds are birds, rupees are money. A bare
  number is accepted only as the answer to a question. Anything else is asked about.
- `/api/farm/bargain` stays for the home page and the farm options (decided 2026-12-24): those pages have no undo, so
  they offer a changed farm first, which is what it answers. The farm screen uses `/api/farm/say`.

**When the rules answer `unclear`** and the farmer is signed in with AI on, the hosted model turns the sentence into
actions from the same list, in a fixed format. As with today's what-if questions, a number or option counts only if the
words contain it. The result passes the same limits. If it is a question and not an order, the advisor answers it
from its sources, as now. Without AI, Asha says she did not understand and gives two examples.

### 5.3 Acting at once, or asking first

She acts at once when the order is clear, allowed and can be undone. She asks first when:
- the words fit two readings, or a number has no unit;
- it is a goal, because there are several ways to reach it;
- the choice does not suit the bird or the shed: she says why and names what does;
- the size is outside the limits: she says the limit and offers it;
- the farm on the screen would be left.

After a change she says what changed, then the new yearly result against the old one. The result comes from the
calculator; until it arrives she says only what changed. If it fails, she says the figures could not be worked out.
The change stays, and Undo works.

### 5.4 Goals and bargaining

1. **Goal:** income a month or a year, a budget, lower cost, more profit, or room for more birds. An amount "a month" is
   the yearly result divided by 12, as on the screen today.
2. **Questions:** at most two, and only what is not known yet: the money available, then the land.
3. **Offer:** up to three different farms. Each says birds, cost to start, result a month and what changes. She says
   plainly when more of the same birds loses more, and when no farm reaches the goal.
4. **Bargain:** "too costly", "no cages", "not on contract", "make it longer instead", "fewer birds". Each narrows the
   search and gives new offers.

The talk so far is a small record: goal, budget, land, what was ruled out, and the open question. The browser holds it
and sends it with each request; the server stores nothing. It is cleared when the farm changes to another one, when the
farmer says "start over", and on a reload.

### 5.5 One undo

The history moves out of the 3D view into the farm's shared state (`FarmWorkspaceContext`). A step holds the settings,
prices and loan terms. One order is one step, even with several changes, and so is one drag. Farms only being offered
are left out. History is per farm and is not kept after a reload, as now.

### 5.6 Farms

- **"Start another farm":** the open farm is saved first through the existing autosave. Then the setup questions open. If
  the save fails, she says so and stays on the farm.
- **Not signed in** (the demo, or a farm kept on the device): planning a farm needs an account, so she says so and offers
  sign-up. A farm kept on the device stays there and can be saved to the account, as now.
- **"I don't like this farm":** she asks what is wrong (cost, income, size or bird) and offers changes. If the farmer
  still wants a new one, this one is saved and kept.
- **"Open my Nagpur farm":** opens the saved farm whose name fits; if several fit, she asks which.
- She never deletes a farm.

## 6. When things go wrong

| Case | What happens |
|---|---|
| No microphone, or permission refused | Typing in the same window |
| Offline | Buttons work; Asha says she needs the internet |
| AI over its daily limit or failing | Orders read by rules still work; she says harder requests must wait |
| Misheard words | The words heard are shown; Undo takes the change back |
| A new order while one is being worked out | The old request is stopped; an old answer never changes the farm |

## 7. Testing

- **Request set:** `datasets/eval/farm-orders.json`, about 100 requests in English, Hindi, Marathi and Hinglish, each with
  the expected answer. It starts with every fault in section 2. It runs without AI in `npm test`, and all must pass.
  New Hindi and Marathi sentences are marked for a native reader.
- **AI fallback:** about 20 harder sentences, run by hand, never beside another model run.
- **Unit:** `applyActions` for each action, refusals, one undo across settings, prices and loan, and stale answers.
- **Same figures:** existing calculation and export tests keep their expected figures.
- **Browser, voice off:** order and undo, goal to bargain to accept, start another farm with a failed save, phone layout at
  360 px in three languages, keyboard only, and no 3D. The farm tests that depend on the old layout are rewritten.
- `npm run ci`, `npm run test:e2e` and `npm run test:e2e:scene` pass before the merge.

## 8. Order of work

1. The list of actions, `applyActions` and the one undo, under the present screen.
2. `/api/farm/say` and the request set, then the AI fallback.
3. The new screen.
4. Asha acting at once, goals and bargaining, and farms. Built as three plans: 4 (acting at once, questions, Undo),
   5 (goals and bargaining) and 6 (farms by voice). The clean-up in step 5 is therefore plan 7.
5. Remove the old farm screen and `/new`; docs. (`/api/farm/bargain` stays, see 5.2.)

Each step leaves a working app that the owner can look at. No database change is needed.

## 9. Risks

| Risk | Answer |
|---|---|
| A misheard order changes the farm | Acts only on clear orders, says what changed, one Undo |
| Rules miss how farmers really speak | The request set grows with each miss; AI reads the rest |
| A default price makes a farm look better than it is | Offers name the price they rest on, and mark unverified prices "verify" |
| A small feature is lost with the old screen | The checklist in section 7 of the rebuild spec is checked before step 5 |

## 10. For the next spec: different birds in different sheds

Found in the project's own sources, so that it is not looked up twice:
- TNAU, biosecurity: birds of different ages should not be kept in the same house.
- TNAU, housing: 50-100 feet between chick and grower sheds, and at least 100 metres between grower and layer sheds.
- DAHD 2015: separate staff for each species as far as possible.

None of these passages speaks directly of broilers beside layers. That needs its own source, or the mark "verify".
