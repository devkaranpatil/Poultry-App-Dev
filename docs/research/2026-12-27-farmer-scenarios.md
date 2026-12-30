# What farmers ask, and what the app does with it (research, 2026-12-27)

Status: research and a proposed split into projects. Nothing here is built or approved yet.

## 1. How this was checked

32 ordinary sentences were sent to the rules behind `POST /api/farm/say` (`backend/services/say.js`), with a 20 m x 7.6 m
broiler shed in Pune and no land given. A signed-in farmer's unclear words go on to the AI (`/api/ai/orders`, then the
advisor); that second step was **not** tested here.

| Result | Count | Sentences |
|---|---|---|
| Right | 1 | "add 3 more sheds" |
| Misread | 2 | "I have 100 acres, I want to make more profit, add more farms": the acres are dropped and three farms of 163-192 birds are offered. "I need a loan of 10 lakh": becomes a loan *share* of 10,00,000%, which the browser's 0-100 limit then refuses |
| Unclear | 29 | all the rest, among them "how many birds can I keep on 2 acres" and the same in Hinglish, Hindi and Marathi |

**What is already there and can be built on**
- The planner works out birds from land (`planFarm`, `layoutSheds`), but only on `/start`. The farm itself has no land.
- Up to 50 identical sheds, and several kinds of birds, one shed group each (at most four). Two groups of the same bird
  with different sizes are not possible.
- Manure per week, water per day, hot months, vaccination dates and siting rules are calculated, but the guide cannot
  be asked for them by the rules.

## 2. More land does not mean more profit

The planner's own figures in Maharashtra, default prices, no loan:

| Farm | Sheds | Land used | Cost | Result a month |
|---|---|---|---|---|
| 1 acre filled with broilers, 15,508 birds | 4 | 1.00 acre | Rs 86.2 lakh | loss of Rs 2.38 lakh |
| 50,028 broilers | 11 | 3.14 acres | Rs 2.78 crore | loss of Rs 7.67 lakh |
| 50,058 caged layers | 9 | 2.65 acres | Rs 3.01 crore | profit of Rs 13.19 lakh |

1. **The planner's ceiling of 50,000 birds takes about 3 acres.** On 100 acres, money, market, feed, consent and disease
   are the limits, not land. The honest answer to "I have 100 acres" is about 3 acres of sheds and a use for the rest.
2. **More sheds of a loss-making bird lose more.** The guide must say so before it adds them.
3. The default prices are still marked for checking (`docs/remaining/09`), so these are planner results, not forecasts.

## 3. The scenarios

Kind of answer: **C** the calculator works it out, **A** it changes the farm, **K** an official source is quoted.

### Land and sheds
| Farmer says | Today | Should do | Kind |
|---|---|---|---|
| How many birds fit in this shed, or in 30 x 100 ft? | unclear | Birds for each kind of bird, with the floor space used | C |
| How many birds or sheds on 2 acres? | unclear | Birds, sheds, land used, cost and result; offer to build it | C, A |
| I have 100 acres, I want more profit | acres dropped | Compare farms by profit, name the real limit, show land left over | C, A |
| Add another house of 5,000 birds | unclear | A second shed group, its own size, same or other bird | A |
| Can I build in stages? | not possible | Build 1 now and 2 later, with money needed at each stage | C, A |
| My plot is long and narrow, or in two pieces | `/start` only, one plot | Plots with their own size; sheds placed on a plot | C, A |
| Do I need NA or panchayat permission? | not covered | The state's position and whom to ask, marked "verify" | K |

### Not enough land
| Farmer says | Today | Should do | Kind |
|---|---|---|---|
| I do not have enough land | unclear | How much is short, then: fewer birds, cages, lease, or buy | C, A |
| Should I lease? | unclear | Rent as a yearly cost: profit after rent, and the highest rent the farm can bear | C, A |
| Can I get a loan to buy land? | not covered | Land price, margin, instalment; the bank schemes in section 4 | C, K |
| Lease or buy? | not covered | Both side by side over the loan's life | C |
| What if the lease ends early? | not covered | Warn when the lease is shorter than the loan or payback | C |

### Money
| Farmer says | Today | Should do | Kind |
|---|---|---|---|
| I need a loan of 10 lakh | misread | Set the share that borrows Rs 10 lakh | A |
| Which loan or scheme can I take? | Loan page only | Answer from the scheme engine, with reasons | C, K |
| What is my instalment? Can I pay in a bad year? | Loan page only | Instalment against profit, and the shortfall in months of trouble | C |
| I have no security to give | not covered | The collateral-free limit (section 4) | K |
| Is contract farming better? | what-if only | Both side by side | C |

### Farm with the poultry
| Farmer says | Today | Should do | Kind |
|---|---|---|---|
| How do I irrigate and farm beside the sheds? | unclear | Split the land: sheds, crops, pond, road. Water for birds and for crops | C, A, K |
| Can I use the manure on my crops? | unclear | Tonnes a year, acres it covers, NPK, money saved or earned | C, K |
| Grow maize for feed | unclear | Acres, tonnes and the share of feed it replaces | C, K |
| Biogas, fish pond, borewell, solar | unclear | What it needs, cost only where sourced | K, some C |

### Running the farm
| Farmer says | Today | Should do | Kind |
|---|---|---|---|
| My birds are dying, or not growing | unclear, then the advisor | Urgent steps, ask age, deaths and signs, send to a vet. **No doses, no diagnosis** | K |
| It is too hot | unclear | The district's hot months and the cooling choices with their cost | C, A |
| No electricity | unclear | What stops in a power cut for this shed, and backup | K, C |
| Neighbours complain of smell and flies | unclear | Litter and distance rules | K |
| How much water, feed or labour? | on part panels | Say the farm's own figure | C |
| Where and when do I sell? The price fell | unclear | Break-even against the price; no invented buyers or forecasts | C |
| Bird flu nearby, a flood, a death in the family | not covered | Reporting steps, insurance, a lighter plan | K |

Indian field studies name the same worries: feed cost, deaths, chicks not arriving on time, late lifting by the company,
price swings, and credit and insurance ([Ajmer broiler study](https://ageconsearch.umn.edu/record/367090/files/sciencedomain%2C%2BSaini40102022AJAEES89611.pdf),
[Punjab backyard study](https://epubs.icar.org.in/index.php/IJEE/article/view/173014)). Read as search extracts only.

## 4. Facts found, and how far they can be trusted

| Fact | Source | Trust |
|---|---|---|
| **Canara Bank land loan:** small and marginal farmers, share croppers and tenants; up to Rs 10 lakh; 20% margin; 7-10 years with up to 24 months' holiday; land after buying at most 5 acres dry or 2.5 acres irrigated | [Canara Bank](https://www.canarabank.bank.in/land-for-agricultural-purpose) | Page read |
| **Bank of Baroda land loan:** small and marginal farmers, tenants, women who own land; margin at least 10% above Rs 50,000; 7-12 years with up to 24 months' holiday | [Bank of Baroda](https://bankofbaroda.bank.in/business-banking/rural-and-agri/loans-and-advances/scheme-for-purchase-of-agriculture-land) | Page read, most of it |
| Both name "allied activities"; **neither names poultry** | same | Farmer must confirm with the branch |
| SBI's land purchase scheme | old page now leads to an error page | **Do not show** |
| No security needed on farm and allied loans up to Rs 2 lakh | [All India Radio, Dec 2024](https://www.newsonair.gov.in/rbi-increases-collateral-free-agricultural-loan-limit-from-rs-1-6-to-rs-2-lakh); new KCC directions reported from 1 Jan 2027 | Search extract; verify with RBI |
| **Leasing differs by state (2016):** Kerala and Manipur ban it; Bihar, Karnataka, Madhya Pradesh and Telangana allow only some owners; in Punjab, Assam and Gujarat the tenant gains a right to buy after a period; Maharashtra: see Act XXVIII of 2023; Andhra Pradesh at least 6 years; West Bengal share cropping only | [PRS summary of the NITI Aayog report](https://prsindia.org/files/policy/policy_committee_reports/1462166826_Report%20Summary-%20Land%20Leasing.pdf) | Read, but ten years old: show as "check the law today" |
| Kisan Credit Card loans sanctioned from 1 Jan 2027: no security or margin up to Rs 2 lakh a borrower, allied activities included | [RBI KCC Directions 2026, paragraph 23](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13522&Mode=0) | Page read 2026-12-28. KCC loans only; the waiver covers secondary collateral, not the asset the loan pays for |
| Maharashtra: leasing out land of a Scheduled Tribe person needs the Collector's prior permission, given only if the person leasing in is also of a Scheduled Tribe | [Act XXVIII of 2023, section 3(1) proviso](https://prsindia.org/files/bills_acts/acts_states/maharashtra/2023/Act28of2023MH.pdf) | Act read 2026-12-28 (PRS copy). Its start by gazette is not confirmed: **verify** |
| NLM pays nothing for land or its lease, and accepts registered leases; Maharashtra's scheme accepts 20 guntha on a 5-year registered lease | already in `schemes.js` and the NLM guideline | Verified in the app |
| Poultry manure 3.03% N, 2.63% P2O5, 1.4% K2O; half the nitrogen is lost in 30 days if left open | [TNAU manure](https://agritech.tnau.ac.in/org_farm/orgfarm_manure.html) | Page read |
| Composted poultry waste at 6 tonnes a hectare for all crops; 50 days with paddy straw | [TNAU compost](https://agritech.tnau.ac.in/org_farm/orgfarm_poultry.html) | Page read. For compost, **not** raw manure |
| ICAR-IARI's 1-hectare farm joins crops, fish, 50 birds over the pond, bees, compost and biogas | [Indian Farming, May 2025](https://epubs.icar.org.in/index.php/IndFarm/article/download/156188/62907/493524) | Read. 50 birds, so not a model for a commercial shed |
| Drip and sprinkler: 55% for small and marginal farmers, 45% for others | secondary sites | Verify with the official guideline |
| Solar pumps (PM-KUSUM B): 30% centre, 30% state | secondary sites, which disagree on the end date | **Do not show** until MNRE's page is read |
| Poultry sheds on farm land: Karnataka exempted them from conversion in 2022; no such rule found for Maharashtra | [ThePrint](https://theprint.in/india/karnataka-govt-issues-circular-exempting-use-of-agricultural-land-for-poultry-farming/1203968) | News report; verify |
| Birds for each hectare of fish pond | no Indian official figure found | Gap |

DAHD's site refused automated reading, so whether AHIDF and NLM-EDP take new applications after 31 March 2026 is
**not confirmed**. The app shows NLM-EDP today; someone should open the DAHD page and check.

## 5. Proposed projects, in order

Each gets its own design, plan and tests.

| # | Project | Gives the farmer | Needs |
|---|---|---|---|
| 1 | **Land and houses** | The farm knows its land. "How many fit?", "2 acres", "add another house of 5,000", "100 acres, more profit". Several houses with their own sizes, also of the same bird | the farm's saved shape, planner, 3D, actions |
| 2 | **Lease, buy or loan for land** | A Land section in the cost: owned, leased or bought, in the yearly result and the loan; what to do when land is short | 1 |
| 3 | **Ask anything about my farm** | The guide answers questions from the farm's own figures, without AI, then hands over to the sourced advisor. Fixes the loan sentence | better after 1 and 2 |
| 4 | **Farming beside the sheds** | Land split, manure to crops, water, maize for feed | 1, new sources |
| 5 | **Trouble on the farm** | Deaths, heat, power cuts, smell, price falls: safe steps, sourced | 3 |

Every scenario in section 3 becomes a line in the evaluation set (`datasets/eval`) in English, Hindi, Marathi and
Hinglish, so "it understands farmers" is a score and not an opinion.

## 6. Space for each bird, and fitting more on the same land (owner's request, 2026-12-27)

Part of project 1. **10,000 housed birds do fit on 1 acre for most kinds of bird, but not for every kind:**

| Bird and shed | Space a bird (planner) | Land for 10,000 | Most on a square acre, 10 m kept to the boundary |
|---|---|---|---|
| Broiler, open shed | 1 sq ft | 0.66 acre, 3 sheds | about 10,700 |
| Broiler, controlled shed | 0.7 sq ft (secondary source) | 0.33 acre, 1 shed | about 13,000 |
| Layer in cages, open shed | 0.85 sq ft | 0.54 acre, 2 sheds | about 12,600 |
| Layer on the floor | 2 sq ft | **1.28 acres**, 5 sheds | **about 5,300** |
| Desi, open shed | 1 sq ft | 0.66 acre, 3 sheds | about 10,700 |
| Free range | 250 adult birds a hectare (TNAU housing) | **about 99 acres** | about 100 |

Land for 10,000 is the planner's present rule: 10 m between sheds, 5 m to the edge. No room is counted for a road, feed
store, manure or a house, so real farms need more.

Faults and gaps found:
- **Boundary:** the planner keeps 5 m to the plot's edge, but CPCB's siting rule, already in the app, is 10 m above
  5,000 birds. At 5 m the same acre appears to hold 13,152 broilers, and by area alone 15,508.
- **Shape:** when only the area is known, a plot's shape is not considered.
- **Bird size:** space is fixed for each kind of bird. TNAU gives broilers 0.5 sq ft to day 18 and 1.1 sq ft from day 19
  to 42, more than the planner's 1. Sale weight can be changed without changing the space.
- **Overcrowding:** floor space can be set down to 0.4 sq ft for any bird, below every figure above.
- **Cage levels** do not change the number of birds or the cost in the planner, so "add a level" cannot be offered yet.
