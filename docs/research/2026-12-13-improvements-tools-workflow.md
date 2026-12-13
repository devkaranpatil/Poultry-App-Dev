# Improvements, tools and workflow (research, 2026-12-13)

What similar products do, what would make Kukkut better, which tools would improve the 3D model and the frontend,
and a better way to work on the app. Web sources are listed at the end. Most competitor facts come from the
vendors' own pages and are **not independently verified**.

## 1. Existing solutions

| Kind | Examples | What they do | How Kukkut differs |
|---|---|---|---|
| Farm record apps (running a farm) | Broilr, My Poultry Manager, PoulSoft Broiler, PoultryCare, FarmSmartly, PoultryApp | Flock logs, feed and mortality records, FCR, vaccination reminders, multi-user | Kukkut plans a farm **before** it is built; these keep records **after**. None found shows a sourced cost, scheme and loan plan |
| Integrator and climate tools | Climora 360 (Indian contract broiler farms), Fancom (climate and feeding control) | Supervisor dashboards, house climate | Aimed at integrators and running houses, not at a farmer deciding whether to build |
| ERP | POLOXY, NavFarm | Hatchery, feed mill, farm and accounts in one system | Enterprise scale and price |
| DPR generators | Finline (paid, NABARD/PMEGP/Mudra formats), CA firms such as Sharda Associates | A bank project report in minutes, or prepared by hand | Kukkut's report comes from the same sourced calculator the farmer sees, with "verify" marks, risk and the 3D design. It is free |
| Official model DPRs | NCDC sample broiler DPRs, TNLDA model DPR (NLM-EDP), DAHD model DPR, NABARD unit-cost booklets | Templates and unit costs | Kukkut already reproduces NABARD's units within 1.3% and uses them as its basis |

**What follows from this:** no planning tool was found that combines sourced costs, schemes, a loan, risk, a 3D
design and a local-language assistant. The gap Kukkut fills is real. The easiest way to win users is to **connect
to the record-keeping step**, so the plan becomes a plan-versus-actual tracker once the shed is built (already item
4 of "Next, after validation").

## 2. Ways to improve the app (in priority order)

1. **Validation before features.** Show the estimate to 3–5 growers, a consultant and a bank officer, and record
   whether they would use it in a real decision (launch-readiness task 4). Every item below is worth less until then.
2. **Close the production gaps** (`docs/launch-readiness.md` task 6): run the new backup job, confirm the API's Sentry
   DSN, buy a domain (it unlocks Resend email and a trustworthy address), and enforce a password minimum until
   leaked-password protection is affordable (it needs the Supabase Pro plan).
3. **Dated prices.** A small weekly price table (broiler farm-gate by state, NECC eggs, feed, chicks), each row with
   its date and source, and break-even shown against the recent range rather than a single price.
4. **A shareable one-page feasibility summary** for a bank or adviser, built from the existing PDF data.
5. **Voice in, in the farmer's language.** The chat already has a microphone button. Bhashini (the Government of
   India language platform) offers Hindi and Marathi speech-to-text and translation APIs. Check its terms and quotas
   before building on it.
6. **Hinglish quality.** The assistant now answers in the question's language, including Hinglish (2026-12-13).
   Qwen3-4B writes Hinglish less reliably than Hindi. If the new eval questions fail often, try an Indic model:
   Sarvam's open Sarvam 30B and 105B (Apache 2.0, 2026) were trained on native script, code-mixed and romanised text,
   but are too large for the free ARM server's CPU. Use them through a hosted API in the provider chain, not locally.
7. **Offline field use.** A service worker exists (`public/sw.js`). Make the guest farm and its figures work with no
   signal, and queue AI questions.
8. **Batch calendar and cash flow** across the year (placements, vaccinations, sales).

## 3. Tools for the 3D model

Current stack: three.js **r160** (December 2023), React Three Fiber 8, drei 9; adaptive DPR, on-demand frames on
software WebGL, instanced flock, three `.glb` models in `public/models`.

| Tool | What it gives | Effort / risk |
|---|---|---|
| **glTF-Transform CLI** (`gltf-transform optimize in.glb out.glb --compress meshopt --texture-compress ktx2`) | Smaller `.glb` files (meshopt geometry, KTX2/Basis textures that stay compressed on the GPU) | Low. Needs the meshopt decoder and KTX2 loader wired into GLTFLoader. Test the KTX2 loading; one forum thread reports a texture-blob error |
| **gltfjsx** | Turns a `.glb` into a typed R3F component with instancing, so models can be edited as code | Low |
| **r3f-perf** (WebGL) / **r3f-webgpu-perf** (WebGPU) | On-screen frame time, draw calls, memory and shader count while developing | Low |
| **drei `PerformanceMonitor`** | Lowers quality on a sustained frame-rate drop and raises it again on recovery. Today's quality level is chosen once | Low |
| **Spector.js** / three.js Inspector | Frame capture to find expensive draw calls | Low (developer only) |
| **Upgrade three.js r160 to current, R3F 8 to 9** | Two years of fixes and faster shadows and instancing. R3F 9 needs React 19 | Medium. A separate branch, run the 3D sweep (`npm run test:e2e:scene`) |
| **WebGPU renderer** | Compute-shader flock and more birds on screen | High. `@react-three/postprocessing` and shader-patching drei helpers do not run on WebGPURenderer, and R3F's WebGPU default is still in the v10 alpha. Wait until it is stable |
| **Blender + CC0 assets** (Poly Haven for textures and HDRIs) | Realistic fittings and ground | Medium. Run every asset through glTF-Transform |

Recommended order: r3f-perf and PerformanceMonitor first (measure), then the glTF-Transform pipeline, then the
three/R3F upgrade on its own branch. Leave WebGPU for 2027.

## 4. Tools for the frontend

- **Playwright screenshot tests** (`toHaveScreenshot`) for the 3D model's fixed camera views, so a visual
  regression (like the rising motes removed today) is caught in CI, not by eye.
- **Bundle report** (`rollup-plugin-visualizer`) to see what the 3D and PDF code add to first load. Keep jsPDF and the
  3D scene lazy.
- **Sentry source maps and releases** (`@sentry/vite-plugin`), so frontend errors point at real lines. The SDK is
  already installed.
- **Storybook** only if the component count grows. The current Testing Library tests cover components well.

## 5. A better workflow

- **Keep:** short branches with one PR each, CI, the 3D sweep, automatic deploys with a smoke test and rollback.
  These already work well.
- **Preview deploys per PR:** Cloudflare Pages can build every branch, so the 3D changes can be checked on a phone
  before merging.
- **Dependency bot** (Renovate or Dependabot), grouped weekly. Four of the last thirteen PRs were fixes for audit
  advisories that a bot would have opened automatically.
- **Eval as a regression gate:** run a 15-question subset of `datasets/eval/assistant-questions.json` against a
  hosted provider on PRs that touch `backend/services/assistant`, `backend/routes/ai.js` or the knowledge base, and
  the full set weekly. Fail the job if the score drops.
- **Staging database:** a Supabase branch (or a second free project) for migrations, instead of applying them to
  production by hand first.
- **One status file:** `docs/launch-readiness.md` is the checklist. Update it in the same PR as the change, as was
  done until 2026-12-04 and missed for PRs #11–13.

## Sources

- Competitors: [Broilr](https://play.google.com/store/apps/details?id=com.broilr.app),
  [My Poultry Manager](https://play.google.com/store/apps/details?id=com.bivatec.poultry_farmers_app&hl=en_IN),
  [PoultryApp](https://www.poultryapp.com/), [Climora 360](https://www.climora360.in/),
  [NavFarm](https://www.navfarm.com/poultry/), [PoulSoft Broiler](https://play.google.com/store/apps/details?id=com.poulsoft.broiler&hl=en_IN),
  [FarmSmartly](https://farmsmartly-web.s2vapps.com/), [Finline poultry DPR](https://www.finline.in/project-report/poultry-farm),
  [NCDC sample broiler DPR](https://www.ncdc.in/documents/downloads/191508052020.Sample_DPR_Broiler-Farming.pdf),
  [TNLDA model DPR](https://www.tnlda.tn.gov.in/assets/pdfss/Model_DPR_Poultry.pdf)
- 3D: [utsubo three.js tips 2026](https://www.utsubo.com/blog/threejs-best-practices-100-tips),
  [WebGPU migration checklist](https://www.utsubo.com/blog/webgpu-threejs-migration-guide),
  [r3f-webgpu-perf](https://github.com/ektogamat/r3f-webgpu-perf),
  [R3F releases](https://github.com/pmndrs/react-three-fiber/releases),
  [glTF-Transform CLI](https://www.npmjs.com/package/@gltf-transform/cli),
  [meshoptimizer glTF](https://raw.githubusercontent.com/zeux/meshoptimizer/master/gltf/README.md),
  [KTX2 loading thread](https://discourse.threejs.org/t/compressing-a-gltf-textures-with-ktx2/40638)
- Language: [Sarvam-M](https://www.sarvam.ai/blogs/sarvam-m), [Sarvam AI](https://en.wikipedia.org/wiki/Sarvam_AI),
  [Bhashini](https://en.wikipedia.org/wiki/Bhashini), [Glific Bhashini integration](https://glific.github.io/docs/docs/Integrations/Bhashini%20Integrations)
- Supabase: [Password security (leaked-password protection is Pro plan and above)](https://supabase.com/docs/guides/auth/password-security),
  [Pricing](https://supabase.com/pricing)
