# The 3D scene

How the shed visualizer builds what you see, and how it is tested. What real Indian sheds look like, and the sizes the
model uses, are in [3d-model-references.md](3d-model-references.md).

## Where things live

```
src/components/farm/
  FarmModel.tsx              the whole shed, built in stages; dimension guides and focus markers
  MiddlePanel.tsx            canvas, selection, grips, G and S, camera shortcuts, quality level, accessible description
  CameraController.tsx       the camera presets (keys 1 to 9) and framing a part
  PropertiesPanel.tsx        the parts and their options over the model on a phone
  scene/
    shedLayout.ts            where everything goes (pure, unit-tested): bays, roof planes, entry, cages, feeding, birds
    SkyRig.tsx, skyState.ts  sky, sun, moon, stars, lightning and every light, from the hour and the weather
    liveSky.ts               the sky's present state, shared with the materials: wet soil and roofs, wind, leaves
    ShedLamps.tsx            the row of bulbs and their light
    flockMood.ts, flockSim.ts  what the hour and weather make the birds do; how each one moves
    birdShape.ts             the hen's shape: broiler, layer and desi
    rayPhoto.ts, rayShader.ts, rayTree.worker.ts  the ray-traced photo
    ShedStructure.tsx        plinth, frame, roof sheets, walls, entry, tunnel pads and fans
    ShedInterior.tsx         litter or cage floor, the flock, A-type cages, feeding fittings, silo, brooders, water tank
    shedMaterials.ts         frame and sheet looks, wire mesh, curtains, plaster, litter and pad textures
    EditHandles.tsx          the grips of the selected part
    SelectionOutline.tsx     the outline of the selected and hovered parts
    partBounds.ts            the box around a part, for its outline and for framing it
    instancing.tsx           InstanceSet and InstancedPart
    transitions.tsx          build-in, cross-fade and size easing
  SkyBar.tsx                 the time and weather sliders
  RayPhotoDialog.tsx         the ray-traced photo's window
src/lib/dayClock.ts          the hour and weather chosen, and the playing day
src/lib/sceneEdit.ts         the editable parts, their options, locks, grips and snapping
```

## One layout feeds everything

`buildShedLayout({ length, width, eavesHeight, ridgeHeight, roofType })` returns the truss lines (a bay about every 3 m),
the roof planes with the 1.07 m overhang, the line the roof follows over the walls (the end-wall gable and the truss
top), how high each side wall reaches, and for a monitor roof its open band and cap lift. Every post, sheet, wall and
fitting is drawn from it, so they always line up.

`buildInteriorLayout({ length, width, birdType, feedingSystem, cageTiers, birds, quality })` returns the cage rows and
tiers, the feeders, drinkers, pan and nipple lines, troughs, hoppers, silo and brooders, and every bird drawn. It is
deterministic (a seeded generator), so the same setup always gives the same flock.

- The flock is the planner's own count (`flockSize`, the same as the server). At most 1,200 birds are drawn on high,
  600 on balanced and 200 on lite; the model's `userData` records both `birdsTotal` and `birdsShown`.
- Feeders, drinkers, pans and nipples are capped at 900, 500 and 160 of each kind; past the cap the spacing widens.

## The parts

| Part (sidebar tab) | What is modelled | Named objects |
|---|---|---|
| Size | the whole shed: grips for length, width, corner, eaves and ridge | `farm-model` |
| Shed type | open sides, closed tunnel walls with pads and fans, or a backyard shed with a fenced run | `walls-*`, `tunnel-*` |
| Roof | gable, monitor (raised cap over a meshed opening) or lean-to; ridge cap | `roof-model`, `roof-ridge`, `roof-vent` |
| Frame | steel trusses on steel posts, steel trusses on RCC pillars with a ring beam, or bamboo rafters | `frame-posts`, `frame-members` |
| Roof sheet | GI, galvalume, fibre cement, PUF panel or thatch, with corrugation as colour and bump | `roof-sheet` |
| Side walls | low plastered wall, welded mesh, yellow tarpaulin curtains let down part way; winch and cables when automatic | `walls-low`, `walls-mesh`, `walls-curtains`, `walls-winch`, `walls-solid` |
| Entry | door, door with a disinfectant footbath, or an anteroom with its own roof and outer door | `entry-door`, `entry-footbath`, `entry-anteroom` |
| Birds | low-poly hens in the breed's colours on litter, or A-type cages of 2 to 4 tiers | `birds-bodies`, `birds-details`, `litter`, `cages-*` |
| Feeding | round feeders and bell drinkers; pan and nipple lines; auger lines with hoppers and a silo; cage troughs | `feeding-*` |

Group names start with their part, and `partForObjectName` in `src/lib/sceneEdit.ts` maps a click to the part, which
opens the sidebar tab of the same name. Unnamed or `site-*` objects (the plinth, the water tank) select the shed.

## Build stages

1 plinth and floor, 2 frame, 3 roof, 4 walls and entry, 5 cages, feeding and tunnel equipment, 6 birds. Each stage
animates in; changing an option cross-fades the part it changes; resizing eases the whole model.

## Camera shortcuts

`1` overview, `2` front, `3` side, `4` top, `5` inside, `6` entry, `7` side walls (open sheds), `8` feeding,
`9` tunnel fans (controlled sheds). A shed shorter than 6 m is seen corner to corner from inside, so the camera stays
at least 2 m from what it looks at.

## Testing hooks

In development and test builds (not production), `window.__farmScene` is the Three.js scene and `window.__farmEditor`
selects parts and reads the grips. The canvas wrapper carries `data-testid="scene-canvas"` plus `data-build-stage`,
`data-quality`, `data-bird`, `data-feeding`, `data-selected` and `data-mode`, and an `aria-label` that describes the
shed for screen readers.

- `src/test/bird-scene.test.ts` checks the layout rules without a browser: bays, roof planes, monitor and lean-to, the
  entry, fans, the bird cap, cages, feeding and the fitting caps.
- `src/test/scene-edit.test.ts` checks the parts, options, locks, grips and snapping.
- `e2e/scene-options.spec.ts` (tagged `@scene`) opens every option through a share link, inspects what was built,
  checks for console errors, compares screenshots so no two options look alike, and writes screenshots to
  `test-results/scene/`.
- `e2e/editor.spec.ts` covers selecting, dragging, G and S, and the sidebar following the selection.
- `e2e/scene.spec.ts` guards against the WebGL buffer-resize error.

## Time, weather and the flock

The sliders are for looking only: no cost, profit or climate figure reads them. The hour and weather live in a small
clock outside React; `SkyRig` works out the sky once a frame and writes it to `liveSky`, which everything else reads.
The number of lights never changes, because adding one makes the browser rebuild every material.

`moodAt` turns the hour, weather, place, bird and housing into shares of feeding, drinking, resting and so on.
There is no temperature in it: "hot" is a clear afternoon in a warm landscape.

| What the birds do | Source |
|---|---|
| In heat they pant, lift their wings, move apart and drink more | [Defra, Heat stress in poultry](https://assets.publishing.service.gov.uk/media/5a7990d2ed915d07d35b67de/pb10543-heat-stress-050330.pdf) (read) |
| Cold birds huddle and pile | [Government of Manitoba](https://gov.mb.ca/agriculture/livestock/poultry/brooding-temperatures-for-small-poultry-flocks.html) (read; about chicks) |
| Layers want protein and energy in the morning, calcium later in the day | [Lohmann, Split feeding](https://lohmann-breeders.com/files/downloads/PUBLICATIONS/LI/2026/2601-LI-Split-feeding-laying-hens-EN.pdf) (read) |
| Dust bathing peaks in the early afternoon | verify: [PMC8960972](https://pmc.ncbi.nlm.nih.gov/articles/PMC8960972) was seen in search results only |
| Broilers rest for much of the day | verify: [PMC10654592](https://pmc.ncbi.nlm.nih.gov/articles/PMC10654592) was seen in search results only |
| The exact hours of the two feeding peaks | verify: a drawing choice, no source |

## The ray-traced photo

Browsers give pages no access to ray tracing hardware, so `rayShader.ts` follows light paths in an ordinary shader. The
button shows only on high quality with a real graphics chip, not on phones. The photo copies the scene into one list of
triangles, a worker sorts them into a search tree (`three-mesh-bvh`), and samples add up for up to about 45 seconds
while a smoothing pass clears the noise. The live view rests meanwhile.

- Soil, puddles, leaves and litter are drawn again in the photo's own shader; change both when one changes.
- At most 1,500 birds; rain drops, lightning and grass sway are left out.
- `three-gpu-pathtracer` was tried and dropped: on Intel integrated graphics its shader had not built after 80 seconds.

## Known limits

- Curtains are drawn at one position (40% of the opening); the model does not animate them.
- Caged birds do not crowd to one place; only a floor flock gathers, huddles or keeps off wet edges.
- Cages are drawn as translucent boxes with cell dividers, not individual wires.
- The feed store and generator shed are not drawn; the bulbs are for looks, not a lighting plan; the generator is a plain box beside a controlled shed.

## The home page's scene

Separate from the visualizer: `src/components/landing/dawn/`, shown by `DawnStory.tsx`. It shares only the bird flock and
a few geometry helpers.

| File | What it does |
|---|---|
| `DawnScene.tsx` | canvas, camera path along the scroll (`SHOTS`), speed control |
| `DawnLand.tsx`, `dawnSky.ts` | hills, rocks, grass, trees and sky |
| `DawnShed.tsx` | blocks, frame, curtains, roof sheets that lift, bulbs, flock |
| `DawnAir.tsx`, `dawnLens.ts` | light beams, mist and dust; glow, haze, lens and grain |
| `dawnCapable.ts` | who gets the live scene; everyone else sees the still picture |

- One invalid pixel becomes a black screen once the glow spreads it. `dawnLens.ts` clears such pixels first.
- The stills `public/images/dawn-shed*.webp` are pictures of the scene. Render them again if its first view changes.
- The automated browser has no GPU, so tests cover the still picture (and, in the visualizer, not the ray-traced photo). Check the live scene by hand on a real GPU.
