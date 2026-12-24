# Different birds in different sheds

Approved 2026-12-24 under Karan's instruction to decide without asking. Next in the order agreed on 2026-12-23
(farm screen spec, section 8), before the farm manager.

## 1. What the farmer gets

One farm can keep several kinds of birds, each in its own sheds: "2 sheds of broilers and 1 shed of cage layers".
The farm screen works on one kind at a time (the **open sheds**), exactly as today. A row of buttons names the kinds and
switches between them. The yearly result, the cost, the loan and the risk are those of the whole farm.

## 2. The farm

`FarmConfig` gets an optional `others: ShedGroup[]`. It is absent on a farm with one kind, so saved farms, links and
every figure of today's farms stay the same.

A `ShedGroup` holds the shed (sizes, housing, roof, walls, entry, feeding, number of sheds, floor space, cage tiers), the
bird, the farming model and `prices`: only the prices and rates the farmer changed. The rest follow the usual ones for
the bird and the state, also after the farm moves. State, district and category belong to the farm.

- One group for each kind of bird, so at most four. A bird already kept in other sheds cannot be chosen again.
- Opening other sheds swaps them with the open ones. It is looking, not changing: it is not a step of undo.
- The counted subsidy belongs to the farm and stays with the open sheds' prices; groups never hold one.
- There is one loan, on the whole farm. Its terms stay when a kind is added or changed on a farm with several kinds.

## 3. Figures

The server works each group out with the present calculator. The answer stays that of the open sheds, so no screen can
mix eggs with kilos by mistake. For a farm with several kinds it also has `farm`: birds, sheds, area, build cost,
project cost, financed cost, yearly sales, running cost, profit, payback, and a line for each kind.

- **Whole farm:** the money card, "Will it pay?", the loan, the risk, saved farms, shared messages, what the guide says
  after a change, and the siting rules, which depend on all the birds of a farm.
- **Open sheds, with their name shown:** the cost breakdown, prices, break-even, batch calendar, NABARD comparison,
  schemes, design comparison, each part's details.
- No break-even price for the whole farm: eggs and kilos have none in common.
- **Risk:** each kind has its own deaths, prices and outbreaks. The build cost and the feed price move together.
- **Reports:** a table of the whole farm, the loan on the whole farm, then the open sheds in detail. The report says so.

## 4. Changing it

Three actions join `shared/farm-actions.json`, used by the buttons and the guide: `addBirds` (a new shed of that bird, the
open shed's size, opened at once), `openBirds` and `removeBirds`. "Add 500 layers" is `addBirds` then `birds: 500`.
Adding and removing are steps of undo. The last kind cannot be removed.

The guide: "add 500 layers", "I want broilers and layers", "show the layers", "remove the layers", "make the layer shed
20 metres long" (opens those sheds first), in English, Hindi, Marathi and Hinglish. With no such sheds yet, "make it
layers" still changes the bird of the open sheds.

## 5. In 3D

The other sheds stand beside the open one, 100 feet away, as buildings of their real size, frame, roof and walls
without birds in them. One is drawn for each kind, as one is drawn of the open sheds, with a name and the number of
sheds to tap, which opens them.

## 6. Advice shown

When a farm has several kinds: keep each kind and age in its own shed, with its own footwear and tools, and separate
workers as far as possible, with the official source: DAHD, General Guidelines for Biosecurity at Central Poultry
Development Organizations (August 2015): 30 feet between sheds of the same type, 100 feet between different types,
separate equipment for each species, and one age group in a shed.

## 7. Not in this work

Two groups of the same bird, different ages of one bird, and sharing one feed store between kinds (each shed keeps
its own cost lines, as now).
