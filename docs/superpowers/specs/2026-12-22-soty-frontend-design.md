---
date: 2026-12-22
status: approved by owner 2026-12-22, with the 3D home scene (section 9) added at the owner's request
branch: soty-frontend
---

# Frontend refresh: Site of the Year ideas for a farmer's phone

## 1. Why

The owner asked for every page and section to improve, with ideas from Awwwards Site of the Year winners and with
images that match each heading. Kukkut's readers are farmers on low-cost Android phones and the bank officers who
read their reports, so ideas are borrowed for clarity, not spectacle.

**Success looks like:** every home section shows something about the farm instead of describing it; each of the
seven farm sections is recognisable by its photo; no page gets slower on a phone; no figure, source or "verify" mark
is lost.

## 2. Rules

- The palette, Martel and Mukta, radius rule and icons of the 2026-11-07 spec stay.
- No preloader, smooth-scroll library, custom cursor or new dependency.
- Content is visible without JavaScript animation. Motion is CSS or existing framer-motion, off under reduced motion.
- New words go in English, Hindi and Marathi together. Hindi and Marathi need a native reader's check.
- Existing `data-testid`s, roles, routes, API calls, calculations and the 3D scene do not change.
- No invented farmers, quotes, counts or prices. Any figure keeps its source.

## 3. References

Read from entry pages and live text on 2026-12-22; their motion was not observed.

| Site | Idea | Used for |
|---|---|---|
| Lando Norris (2025) | Wall of large photo tiles | Seven-section photo index |
| Lando Norris (2025) | On Track / Off Track, one subject two ways | Bird switcher |
| Opal Tadpole (2024) | "Show don't tell" | Scroll-through shed |
| Don't Board Me (2024) | A 404 worth reaching | Hen on the 404 |
| Lusion v3 (2023) | One plain statement up front | Hero and closing band |

## 4. Pages

### Home
| Section | Now | Change |
|---|---|---|
| Hero | Text left, photo card right | The 3D dawn scene of section 9 fills the first screen; its still picture paints at once and stays on phones |
| Questions a bank asks | Four text blocks | Four large rows; opening one shows the answer and a link to the demo screen that works it out |
| How it works | Photo, then three texts | On capable screens Estimate, Refine and Report pass while the camera goes from outside the shed to inside it. Elsewhere, three cards with the existing photo |
| New: what the plan covers | None | **Photo index** of the seven farm sections, each linking to that section in the demo |
| For the bank | Photo and list | Report page drawn in HTML beside the photo; the three points mark their part of it |
| Birds | Four tiles, repeated shed photo | **Bird switcher:** three tabs, one large photo and that bird's own text. Coverage figure becomes a band below |
| AI adviser | Four text rows | One sample question at a time, with what the adviser looks up; the corrected privacy line stands apart |
| Questions and closing | Accordion, green box | Accordion stays, wider; closing band uses the land photo |

### Other public pages
- **Start:** photo cards for the bird question; current answers listed beside the question on wide screens.
- **Result:** loading, comparison and "no plan" states restyled; the main figure leads each card.
- **Sign-in, sign-up, passwords:** panel photo differs for sign-in and sign-up; form spacing and error states tidied.
- **Support:** email and reply time beside the form. **Legal:** index that marks the section being read.
- **404:** hen photo with three useful links.
- **Header and footer:** current page marked; phone menu gets larger rows; footer grouped by task.

### Signed-in pages
- **Dashboard:** latest farm shown large, the rest in the grid; empty and error states. Each bird type gets its own
  photo (`layer-floor` shows caged hens today, which is wrong).
- **Account, admin:** grouped cards, consistent headings and empty states.
- **Farm workspace:** each section opens with a slim photo band and its key figure. Tabs, money screens and tables get
  spacing, hierarchy, loading and empty states only.

## 5. A false statement to correct

`landing.faq4A` says the AI runs on our own server and nothing goes to an outside AI service, in all three languages.
The privacy policy (`privacy.shareBody`) and README say Groq or NVIDIA receive the question and the farm figures,
without name or email. The home page will say the same as the policy. A test will fail if the old claim returns.

## 6. Images

The five current photos fit and stay. Nine are added, made on the Gemini website's free plan, as WebP in two widths.
Style: realistic documentary photo, warm morning light, straw yellow and forest green, red laterite soil, Indian
farms, healthy birds, no writing, logos or faces to camera.

| File | Shows | Used for |
|---|---|---|
| `broilers-close` | White broilers on litter | Broiler tab, dashboard, start |
| `layers-litter` | Brown hens on litter with nest boxes | `layer-floor` on the dashboard |
| `water-line` | Hens at red nipple or bell drinkers | Water |
| `feed-grain` | Hands holding feed over a feeder | Feed and calcium |
| `chicks-brooder` | Chicks under a warm lamp | Chickens and health |
| `manure-compost` | Dry litter being turned for compost | Manure and waste |
| `shed-monsoon` | Shed with curtains lowered in rain | Climate |
| `land-above` | A shed among fields from above | Sheds and land, closing band |
| `hen-path` | One hen on an empty path | 404 |

Money uses the existing `project-papers`. Alt text describes the scene in all three languages.

## 7. Speed

Only the hero photo loads eagerly. Added photos are lazy, at most 60 KB small and 180 KB large. The home page's
JavaScript may grow by at most 10 KB compressed; build output is compared before and after.

## 8. Tests and order

Unit tests for each new component, message parity across languages and the privacy text. Browser tests at 360, 390,
768 and 1440 px for tabs by keyboard, section links, no sideways scroll and accessibility in both themes. Then
`npm run ci` and `npm run test:e2e`; the 3D suite runs because the workspace shell changes.

1. Privacy text and wrong dashboard photo
2. Images
3. Home
4. Start, result, sign-in, support, legal, 404, header and footer
5. Dashboard, account, admin
6. Farm workspace

Each step is checked before the next. Commits, merging and pushing wait for the owner.

## 9. The 3D home scene (added 2026-12-22)

The owner asked for a home page model like igloo.inc, with high-quality light, textures, shaders and effects. Watched
in a browser on 2026-12-22: one building in a hazy, nearly single-colour landscape; blocks lift off and light glows
through the gaps; scrolling moves the camera through a distorted transition into the next scene.

**Kukkut's own version:** an open-sided poultry shed at dawn among red laterite hills. Roof sheets lift one after
another, warm light and dust rise through the gaps, curtains move in the wind, and hens walk inside. Scrolling lifts
the roof, then takes the camera in among the flock while the three "how it works" steps pass.

- Everything is generated in code (no downloaded models or textures) with the `three` and React Three Fiber
  versions already installed; no new dependency.
- Loaded only after the page is ready, and only on screens at least 1024 px wide with WebGL 2, enough memory, no data
  saver and no reduced-motion request. Everyone else gets a still picture of the same scene.
- It pauses off screen and in a hidden tab, and lowers its resolution if frames are slow.
- The words are ordinary page text over the scene, readable without it.
- Rule 2's 10 KB limit covers what every visitor downloads; the scene is a separate file.
