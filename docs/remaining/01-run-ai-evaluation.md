# 01. Run the assistant evaluation to the end

**Rerun of the three failures, 2026-12-31:** `shed-rate`, `edge-no-source-quail` and `edge-typos` pass, 3 of 3 on NVIDIA alone and 3 of 3 on Groq (`primary`) alone, one run each. Reports: `backend/.data/eval-2026-12-31T06-02-22-138Z.txt` and `eval-2026-12-31T06-03-36-962Z.txt`. The other questions were not rerun. The GitHub workflow `Assistant eval` skipped its questions on 2026-12-28 while showing green: the `NVIDIA_API_KEY` secret is not set.

**Fixes (2026-12-14, branch `eval-answer-fixes`):** all seven problems below were fixed in code, and the eval checks were tightened so the weak answers now fail:
- **`shed-rate`:** the project facts now give the planner's shed rate and its source (Rs 319 per sq ft, NABARD Unit Cost 2023-24, Jharkhand). Rule 1 says to give the project's NABARD figure first when the sources list several states.
- **`edge-typos`:** the facts list the CPCB distances for farms above 5,000 birds (`siting.forFarmsAbove5000Birds`), and rule 1 says a question about another farm size is answered for that size.
- **`edge-no-source-quail`, `hi-in-english-app`:**
  - Rule 2 is repeated as the last line of the message (`NO_SOURCE_REMINDER`).
  - The rule says "no figures at all".
  - `hi-in-english-app` must now say there is no source and give no feeding count.
- **`mr-consent`:**
  - The Marathi instruction names the Hindi words to avoid.
  - Marathi with more Hindi marker words than Marathi ones is not cached.
  - The check bans तुम्हारी, कम से कम, पंजीकरण and है.
- **`whatif-5000`:**
  - The greeting rule is sent only with a short message that has no figure.
  - `ECHOES_PROMPT` catches the copied sentence.
- **`whatif-mortality-10`:** a price or rate change is kept only when the question names it (`ASSUMPTION_WORDS` in `backend/services/whatIf.js`).

**Re-run results, 2026-12-14:**
- **Groq and NVIDIA chain, 16 questions:** 13 of 16. `shed-rate`, `edge-typos`, `whatif-5000` and `whatif-mortality-10` pass, and so do the siting, cost and NABARD questions around them.
- **After the no-source reminder, NVIDIA alone:**
  - The quail and Hindi feeding questions pass, and five regression questions still pass.
  - **Nemotron still writes Marathi mixed with Hindi**, so `mr-consent` fails on NVIDIA.
  - **`hinglish-nlm` fails on NVIDIA too**: Hinglish was answered in Devanagari in the weekly set of 2026-12-14, 47 of 49 (`datasets/eval/ci-sets.json`). Still open.
- **Groq alone could not be measured:** its daily limit was used up (502 on every question). Run it again after the reset with this command:

```
npm run eval:assistant -- --provider=primary --delay-ms=15000 --only=edge-no-source-quail,hi-in-english-app,mr-consent,hinglish-nlm,edge-typos,whatif-mortality-10
```

**Status (2026-12-13, full run on hosted models):** `npm run eval:assistant -- --provider=primary,nvidia`, 89 questions: **85 of 89** as scored (fact 36/38, project 12/12, what-if 11/11, edge 13/15, **language 8/8**, http 5/5), and **86 of 89** after an eval fix: `nlm-edp` was right ("Rs 25 lakh") but the model wrote a narrow no-break space (U+202F) that the pattern's plain space did not match. `evalAssistant.js` now turns such spaces and no-break hyphens into plain ones before matching. Report: `backend/.data/eval-2026-12-13T18-40-05-635Z.txt`.
- **Provider mix:** `primary` (Groq, `qwen/qwen3.8-27b`) answered about 10 questions, then hit the free tier's per-minute limit and, after about 45 questions, its **daily limit of 200,000 tokens**. NVIDIA answered the rest, so this score mostly measures NVIDIA's model. At about 2,800 tokens a question, the free Groq tier carries about 70 questions a day in production before falling through to NVIDIA.
- **The answer-language rule works.** Both Hinglish questions were answered in Hinglish in Latin letters, the English question in the Hindi and Marathi apps was answered in English, and the Hindi question in the English app in Hindi.
- **Still failing (3):**
  - `shed-rate`: NABARD's Rs 319/sq ft was not found. Retrieval took an Arunachal Pradesh row (Rs 255) from the 28-state table.
  - `edge-no-source-quail`: says there is no source, then gives temperatures anyway (rule 2 says no numbers).
  - `edge-typos`: "distance from houses for a big poultry farm" was answered for this 1,054-bird farm (the CPCB rules do not apply), not with the 500 m rule for big farms.
- **Passed, but wrong or weak** (the patterns are too loose to catch these):
  - `hi-in-english-app`: Hindi as required, but the content is invented ("डायरी के अनुसार, एक बार दाना देना पर्याप्त है"). The question needs a pattern for the actual feeding guidance.
  - `mr-consent`: the figure is right, but the Marathi is mixed with Hindi words (तुम्हारी, कम से कम, पंजीकरण). Part of the native review, task 10.
  - `whatif-5000`: the answer ends with a sentence copied from the prompt's guidance ("If you only have a greeting or thank you, I'll reply..."). `ECHOES_PROMPT` does not catch it.
  - `whatif-mortality-10`: the what-if extraction added a change that was not asked for (`growingChargeInrPerKg: 10`, from "10 percent"). The figures came out right because a growing charge does not affect an independent farm, but on a contract farm they would not.

**Status (2026-12-13, laptop):** the set now has **89 questions**: four language questions were added and one changed, because answers now follow the question's language instead of the app's (an English question in the Hindi app gets English; Hinglish gets Hinglish; see `backend/services/assistant/language.js`). A full run was started on the CPU laptop with the configured chain `local,primary,nvidia`. It was **stopped after 26 questions because the laptop ran out of memory**: all 26 passed (26 of the 38 fact questions). Qwen3-4B answered 6; in the other 20 it gave no first word within 45 s and the hosted `primary` model answered. Report: `backend/.data/eval-2026-12-13T17-00-00-713Z.txt`. **Still to do:** run the rest on a machine with more memory, or with the hosted chain alone, which is faster: `npm run eval:assistant -- --provider=primary,nvidia`. The language questions (`hi-reply-language`, `hinglish-broiler-space`, `hinglish-nlm`, `en-in-marathi-app`, `hi-in-english-app`) have not run against a model yet.

**Runs not recorded here before (2026-11-27 to 2026-11-29, reports in `backend/.data`):** `nvidia,local` 80/85 and `primary,nvidia` 80/85 on 2026-11-28; `primary` alone 58/85 (most failures were rate limits before the 429 retry).

**Status (2026-11-07):** full run on a CPU laptop after the six scanned scheme PDFs were read with OCR (corpus 46 documents, none unusable): **78 of 85** (fact 36/38, project 12/12, what-if 10/11, edge 12/15, language 3/4, http 5/5), up from 74. Report: `backend/.data/eval-2026-11-07T13-58-33-060Z.txt`. Seven fail: shed-heights (6-7 ft and 10-12 ft not given), shed-rate (319 not given), whatif-5000 (5,010 birds not given), edge-price-forecast (does not say it cannot forecast), edge-typos (500), edge-follow-up (21) and hi-broiler-space (1 sq ft in Hindi). shed-rate and edge-price-forecast were not on the 2026-11-06 list; whether the OCR text or model variation caused them is not checked.

**Status (2026-11-06):** full run after task 12 (28 states' NABARD units and 11 states' schemes) on a CPU laptop: **74 of 85**. The drop came from the new data: three NABARD questions asked for "NABARD's unit cost" with no state (now they name Jharkhand 2023-24), the model quoted another state's unit for this project (now NABARD and scheme passages are tagged by state and the project's state is boosted, and the facts carry the comparison in words), and it dropped the siting rules behind the longer scheme list (now listed earlier, and the under-5,000-birds note names the rules that still apply). Reruns: all 12 project questions and the 3 NABARD questions pass. Still failing: shed-heights, space-broiler, litter-max, edge-typos, hi-broiler-space, and edge-no-source-quail and edge-follow-up, which fail on the code before task 12 too. Reports: `backend/.data/eval-2026-11-05T17-17-22-282Z.txt` (full) and the four after it.

**Status (2026-11-05):** rerun after the price changes on a CPU laptop: **79 of 85**. All 23 project and what-if questions
pass on the new figures. Open fact failures (wording or retrieval, not figures): shed-heights, space-broiler, litter-max,
nabard-layer-1000, plus edge-typos and hi-broiler-space. Reports: `backend/.data/eval-2026-11-04T19-36-44-040Z.txt` and the
three after it.

**Status:** the rerun on the fixed code is done: **78 of 85** on a GPU (2026-11-02), up from 65. Five of its seven
failures are fixed the same day and need a rerun of just those questions; two are open (below).

## Rerun on the fixed code (Qwen3-4B, 20 of 36 layers on a GPU, 2026-11-02)

**78 of 85 passed.** Run in two parts (the first was stopped for lack of memory after 57 questions). Report of the
second part: `backend/.data/eval-2026-11-02T10-51-30-365Z.txt` on the GPU machine.

| Kind | Passed | Failed |
|---|---|---|
| fact | 35 / 38 | space-controlled, litter-max, brooding-reduce |
| project | 11 / 12 | project-siting |
| what-if | 9 / 11 | whatif-5000, whatif-puf |
| edge | 15 / 15 | |
| language | 3 / 4 | hi-broiler-space |
| http | 5 / 5 | |

Tasks 02-07 and 11 are closed by it: every question they were for now passes, except `whatif-5000` and `whatif-puf`,
whose new causes are below.

- `whatif-puf` answered in 19 s: the planner was never asked. "How much would the shed cost with a PUF panel roof?"
  matched none of the what-if words. Fixed: "would ... cost/earn/make/pay/profit" now counts (`looksLikeWhatIf`).
- `whatif-5000`: the answer did not say 5,010, the birds the longer shed holds. Fixed: the planner block says the
  number asked for and the number the shed holds, and to give both.
- `project-siting`: fixed by naming the facts `siting.rulesForThisFarm` and adding `siting.notForThisFarm` (the CPCB
  rules apply only above 5,000 birds).
- `brooding-reduce` (no "70"): the Vikaspedia line reads "reduced at the rate of 5 °F weekly until 70 °F in 6th
  week" after the repair, but TNAU says "until it reaches the room temperature", and a keyword search finds TNAU first.
  Both are right, so the question now also accepts "room temperature".
- `hi-broiler-space` (said 2 sq ft): "डीप लिटर" and "जगह" were not in the glossary swapped into English before the
  question is translated (`FARMING_TERMS`); now "deep litter" and "space" (also "बिछावन", Marathi "जागा"). Not a bare
  "लिटर", which is also a litre. A search on the swapped question finds the 1 sq ft passages (`planner-birds`,
  `tnau-broiler-management`); the 2 sq ft is probably the layer figure in `tnau-housing` next to it.
- Open, to be read in the report before anything is changed (the answers are only in the report on the GPU machine):
  - `space-controlled` (no "0.7"): the keyword search ranks `dataset-production-norms#2` ("broiler in a
    environment-controlled shed: floor space 0.7 sq ft") second, so the passage is found; read what the answer said.
  - `litter-max` (no 8-12 inch range): the keyword search ranks first a `tnau-housing` passage that has the range;
    read the answer.

Rerun the changed ones with
`npm run eval:assistant -- --only=whatif-puf,whatif-5000,project-siting,brooding-reduce,hi-broiler-space`.

## Full result before the fixes (Qwen3-4B, 2026-10-23)

**65 of 85 passed.** Report: `backend/.data/eval-2026-10-23T02-20-31-275Z.txt`.

| Kind | Passed | Failed |
|---|---|---|
| fact | 29 / 38 | shed-heights, litter-max, brooding-reduce, vacc-marek, vacc-rd-f1, vacc-ibd, vacc-lasota, disinfectant, quarantine |
| project | 9 / 12 | project-total, project-working-capital, project-siting |
| what-if | 7 / 11 | whatif-5000, whatif-price-110, whatif-puf, whatif-impossible |
| edge | 12 / 15 | edge-no-source-quail, edge-typos, edge-follow-up |
| language | 3 / 4 | hi-broiler-space |
| http | 5 / 5 | |

What the failures were, and what was changed for them (all on 2026-10-23, with unit tests):

- The four vaccine questions, `edge-follow-up` (LaSota) and probably `disinfectant`: the broiler vaccination table was
  in **no passage at all**. Pages converted from HTML put each table cell in a paragraph of its own; `chunkText` took
  each cell for a heading and dropped it. About 150 tables in 19 of the 21 documents were affected. Tables are now
  joined into one passage under their heading (task 05).
- `brooding-reduce`: the model said to lower the heat "50°F each week". The TNAU brooding page writes "reduce 50F",
  which is 5 °F with the degree sign lost. The degree-sign repair now runs on that page, the TNAU disease page and the
  DAHD rules too.
- `quarantine` (task 06), `project-total` and `project-working-capital` (task 04), `shed-heights` (task 07), the four
  what-if failures (tasks 02 and 03), `edge-typos` (the CPCB page, task 11).
- `project-siting` listed the CPCB distances, which apply only above 5,000 birds, for a 1,054-bird farm. The task 07
  rule ("my farm" questions are answered from the project facts) is meant to cover it.
- Not addressed: `litter-max` (the answer found no depth; the TNAU litter page has "8-12”"), `edge-no-source-quail`
  (gave an incubation temperature after saying there is no source) and `hi-broiler-space` (Hindi answer said 2 sq ft).

## What to do

1. Close browsers and other heavy programs. Run one evaluation at a time. The rerun first embeds the new passages
   (about 4 minutes), then answers.
2. Run it (the models are already downloaded in the polyhouse repo, so point at them instead of downloading again):

   ```
   cd backend
   LLM_MODELS_DIR=C:/Users/karan/Desktop/Development/Polyhouse-App-Dev-master/backend/.models npm run eval:assistant
   ```

   85 questions take about 1 to 1.5 hours. The answers go to `backend/.data/eval-<time>.txt`.
3. To rerun only some questions: `npm run eval:assistant -- --only=id1,id2`.
4. If you stop a run, or it is stopped for you, make sure its processes are gone before starting another (PowerShell):

   ```
   Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*evalAssistant*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
   ```

## Done when

- ~~A run on the fixed code ends with a `# score` line for all 85 questions, and passes at least the 65 above.~~ 78 of
  85 (2026-11-02), recorded in `docs/project-status.md`.
- The five questions fixed on 2026-11-02 pass on a rerun, and the two open answers are read and either fixed or
  accepted.
