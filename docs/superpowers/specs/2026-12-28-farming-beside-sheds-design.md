---
date: 2026-12-28
status: approved by the owner 2026-12-28
branch: land-cost-and-crops
part of: docs/research/2026-12-27-farmer-scenarios.md, project 4 of 5
builds on: 2026-12-27-land-and-houses-design.md
beside: 2026-12-28-land-cost-design.md
---

# Farming and irrigation beside the sheds

## 1. Outcome

The ground left beside the sheds gets a use. The farmer sees which crops, how much water they and the birds need, what
the manure is worth to the crops, and all of it on the land in 3D.

**Success looks like:**
1. "How do I irrigate and farm beside the sheds?", "can I use the manure on my crops?", "put maize on 2 acres" are
   answered in English, Hindi, Marathi and Hinglish, without AI.
2. The crops never stand where a shed or its gap stands, in the plan, in 3D and in the figures alike.
3. Manure used on the farmer's own crops is no longer counted as sold.
4. A farm without crops has exactly the figures it has today.

## 2. The farm's shape

`FarmConfig.land` gains `uses?`, at most 6: `{ kind: 'crop' | 'pond' | 'road' | 'home', areaSqm, crop?, irrigation?, profitInrPerYear? }`.
They share the ground kept today as `reservedSqm`, which stays their total, so the placing rule does not change. An old
farm with kept ground and no uses shows it as "not decided". **No database migration.**

## 3. What is worked out

| Question | How | Source |
|---|---|---|
| Water for a crop | depth for the season x area (1 mm on 1 sq m is 1 litre); rain not taken off | TNAU, 11 crops, such as maize 500 mm in 100 days, sugarcane 2,200 mm in 360 |
| Birds and crops together | the birds' litres a day beside the crop's average a day | farm's own figure and the above |
| Is my water enough? | the farmer types litres an hour of the pump or well: hours a day it must run | farmer |
| Manure | the farm's tonnes a year, and the N, P and K in it | norms in the app; TNAU raw poultry manure: 3.03 % N, 2.63 % P2O5, 1.4 % K2O ([page](https://agritech.tnau.ac.in/org_farm/orgfarm_manure.html); no moisture basis: **verify**) |
| Acres the manure feeds | by the nutrient that is reached first, never by nitrogen alone, against the crop's recommended dose | dose for irrigated maize, without a soil test, 135:62.5:50 kg a hectare ([TNAU](https://agritech.tnau.ac.in/agriculture/millets_maize_irrigated_maize_fertilizer.html), read); other crops only when read |
| Drip and sprinkler help | 55% for small and marginal farmers, 45% for others, of the official unit cost, up to 5 hectares; on leased land a lease of 7 years | PDMC operational guidelines 2023, read. Is it still so in 2026: **verify** |

- **Money from crops:** the farmer types the profit of a year; empty means not counted, and the screen says so. No crop
  prices or yields are guessed.
- **Manure:** the share used on the crops is taken off the manure sold. Compost it first: half the nitrogen is lost in
  30 days if it lies open, and it is ready in about 50 days (TNAU).
- Rain is not taken off the water, because it differs by district and season. This is said beside the figure.

## 4. Safety

- An open pond draws wild birds. The rule on keeping them from the sheds is read from an official source before the pond
  is offered; without one the pond is only drawn, with the warning marked "verify".
- Raw manure is not advised on crops eaten raw.

## 5. Where it is seen

- **Farm, Land part:** "What is the rest of the land for?" with crop, pond, road and home, their area and watering.
- **Water** and **Manure** parts: birds and crops together.
- **3D, Whole land:** rows of the crop, drip lines or sprinklers, the pond and the road; the same in the drawn plan.
  Crops are drawn as instances, so that 100 acres stays as smooth as today.
- **Pay:** one line, "Profit from crops", only when typed. **Reports:** all four.

## 6. Not in this project

Maize as feed (no yield could be confirmed: the ministry's site has an expired certificate), solar pumps and biogas (no
official page read), fish yields, crop prices, and pests and sprays.
