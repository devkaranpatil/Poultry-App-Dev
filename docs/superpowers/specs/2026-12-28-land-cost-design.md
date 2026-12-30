---
date: 2026-12-28
status: approved by the owner 2026-12-28
branch: land-cost-and-crops
part of: docs/research/2026-12-27-farmer-scenarios.md, project 2 of 5
builds on: 2026-12-27-land-and-houses-design.md
beside: 2026-12-28-farming-beside-sheds-design.md
---

# Lease, buy or loan for land

## 1. Outcome

The cost estimate has a **Land** section. A farmer whose land is too small sees what is short and what each way out
costs, and a farmer on leased or bought land sees the profit after paying for it.

**Success looks like:**
1. "I don't have enough land", "should I lease or buy?", "can I get a loan for land?" are answered in English, Hindi,
   Marathi and Hinglish from the farm's own figures, without AI.
2. Rent lowers the yearly profit everywhere the profit is shown (Pay, Loan, reports, Asha), once.
3. A farm on own land has exactly the figures it has today.
4. No land price, rent or law is guessed: a price comes from the farmer, a rule from a source that is shown.

## 2. The farm's shape

`FarmConfig.land` gains `parts?`, at most 3: `{ kind: 'lease' | 'buy', areaSqm, rentInrPerYear?, leaseYears?, priceInr?, loan? }`.
`loan` has the shape of `LoanTerms`. Ground in no part is the farmer's own. Parts together are never larger than the
land. Farms are stored as JSON: **no database migration**. `savedConfig` must name every new field.

## 3. The money

| Way | In the figures |
|---|---|
| Own | nothing, as today |
| Lease | rent is a yearly cost of the whole farm: profit = sales - running cost - rent |
| Buy | the price is added to the money needed, on its own line, never inside the sheds' project cost |
| Loan for land | a second loan beside the sheds' loan, with its own share, interest and years; both instalments are shown and added |

- The sheds' loan and the schemes stay on the sheds' cost only: NLM pays nothing for land or its lease (`schemes.js`).
- Bought land keeps its value, so payback is shown twice: without the land and with it.
- **Highest rent the farm can bear:** yearly profit less the sheds' instalments, for each acre of the leased part. Zero
  or less is said plainly: this farm cannot pay any rent.
- **Lease or buy:** both side by side over the years of the land loan: money at the start, paid each year, paid in all.
  No forecast of land prices.
- Prices are empty until the farmer types them. Without a price the section says what is missing.

## 4. When land is short

The placing rule already gives the ground that is short. The section then offers, side by side, each with the profit it
leaves: fewer birds on the land there is; lease the missing ground; buy it. Nothing is chosen for the farmer. On a farm
that loses money the first line says that more land will not mend that.

## 5. Warnings

| When | Said |
|---|---|
| Lease shorter than the sheds' loan | the loan runs on after the land has gone back |
| Lease under 5 or under 10 years | the scheme in the app that asks for it, by name |
| Any lease with sheds on it | get the right to build, and what the shed is worth at the end, written in the lease |
| Lease in Maharashtra | must be written and registered; land of a Scheduled Tribe owner needs the Collector's permission, given only if the person leasing is also of a Scheduled Tribe; in the Scheduled Areas only a person of a Scheduled Tribe, or others the laws in force there permit, may lease in |
| Lease in another state | the law differs by state; ask the Tahsildar before paying |

## 6. Sources

| Fact | Source | Trust |
|---|---|---|
| Maharashtra allows leasing for "agriculture and allied activities", and names poultry farming; written, registered lease; no tenancy right arises | Maharashtra Act XXVIII of 2023, sections 2(c), 3 | Act read (PRS copy). Its start is reported as 8 May 2026 by one law blog: **verify** |
| The lessee may build only with the owner's express permission, and is paid for what a shed is still worth only if the agreement says so | same Act, rights and duties of the lessee, (i) and (j) | Act read |
| No secondary security and no margin on farm and allied loans up to Rs 2 lakh a borrower. What the loan pays for, such as the land, can still be mortgaged, so this is not shown beside a land loan | RBI/2024-25/96 of 6 Dec 2024; for Kisan Credit Card loans from 1 Jan 2027, the KCC Directions 2026, paragraph 23 | Both read. Whether the 2024 circular was replaced: **verify** |
| Canara Bank and Bank of Baroda loans for buying farm land | the banks' own pages, read 2026-12-27 | Page read. Neither names poultry: "ask the branch" |
| Other states' leasing laws | 2016 report, ten years old | **Not shown** as law; only "ask" |
| SBI land loan | page is gone | **Not shown** |

## 7. Where it is seen

- **Cost:** a Land section: own, lease or buy for each part, with what is short.
- **Pay:** one more line, "Rent for land". **Loan:** the land loan under the sheds' loan, and both together.
- **3D, Whole land:** leased and bought ground in their own colours, with name and area; the same in the drawn plan.
- **Reports:** PDF, Excel, print and the bank summary.
- **Asha:** the sentences of section 1, and "lease 1 acre at 40,000 a year", "buy 2 acres at 15 lakh an acre".

## 8. Not in this project

Drawing up a lease, finding land for sale, stamp duty, tax, and land price forecasts.
