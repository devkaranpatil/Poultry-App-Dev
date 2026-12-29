// What the assistant's model reads: its rules, the project's facts and the numbered sources.
const { APP_NAME } = require("../../config/app");
const { landBreakEven } = require("../poultry/landCost");
const { compareHouseIds } = require("../../validators/houseRules");
const { CPCB_THRESHOLD_BIRDS, SITING_RULES } = require("../../data/poultry/siting");

const LANGUAGES = { en: "English", hi: "Hindi", mr: "Marathi" };
const PASSAGE_CHARS = 650; // per retrieved passage in the prompt (every ~3.5 characters costs the model a token)

// The CPCB distances, for questions about farms above the threshold (not this farm, unless it is one).
const CPCB_LARGE_FARM_DISTANCES = SITING_RULES.filter((rule) => rule.appliesAboveBirds === CPCB_THRESHOLD_BIRDS && rule.distanceM)
  .map((rule) => `${rule.description}: at least ${rule.distanceM} m`)
  .join("; ");

const inr = (value) => `Rs ${Math.round(value).toLocaleString("en-IN")}`;
const round = (value) => (value === null || value === undefined ? null : Math.round(value));

/** Everything the model may quote about this project, all computed by the planner. */
function buildProjectFacts(config, result) {
  const r = result.returns;
  const breakEvenPrice = landBreakEven(result);
  // A farm of one house has `farm` only for the money of its land: its year is the farm's.
  const isOneHouse = result.farm?.kinds.length === 0;
  const year = isOneHouse ? result.farm.returns : r;
  return {
    location: { state: config.stateName, district: config.district || null },
    shed: {
      shedCount: result.shedCount,
      lengthM: Number(config.length),
      widthM: Number(config.width),
      eavesHeightM: Number(config.eavesHeight),
      ridgeHeightM: Number(config.ridgeHeight),
      areaSqm: result.area,
      areaSqft: result.areaSqft,
      housing: config.housingSystem,
      roof: config.roofType,
      frame: config.frameMaterial,
      roofSheet: config.roofSheet,
      sideWalls: config.sideWalls,
      entry: config.entry,
      feeding: config.feedingSystem,
    },
    flock: {
      birdType: config.birdType,
      birds: result.flock.birds,
      sqftPerBird: result.flock.sqftPerBird,
      farmingModel: config.farmingModel,
    },
    climate: {
      zone: result.climate.climateZone,
      group: result.climate.climateGroup,
      hottestMonthMeanC: result.climate.hottestMonthMeanC ?? null,
      humidityPct: result.climate.humidity,
      annualRainfallMm: result.climate.rainfall,
      heatStressMonths: result.climate.heatStress?.severeMonths ?? [],
      advisories: result.climate.advisories,
    },
    // The rules that bind this farm, and the CPCB ones that do not: shown only the first, the model listed the CPCB
    // distances from the SOURCES for a 1,054-bird farm. Kept before the costs and schemes, which grow with the state:
    // behind Maharashtra's four schemes the model ignored them.
    siting: {
      rulesForThisFarm: result.siting.map((rule) => rule.description + (rule.distanceM ? ` (at least ${rule.distanceM} m)` : "")),
      notForThisFarm:
        (result.farm?.birds ?? result.flock.birds) > CPCB_THRESHOLD_BIRDS
          ? null
          : `The CPCB siting distances and the pollution control consent apply only above ${CPCB_THRESHOLD_BIRDS.toLocaleString("en-IN")} birds, so not to this farm of ${(result.farm?.birds ?? result.flock.birds).toLocaleString("en-IN")}. ` +
            `The rules in rulesForThisFarm still apply to it: ${result.siting.map((rule) => rule.description).join("; ")}.`,
      // Asked about "a big poultry farm", the model answered for this 1,054-bird farm and left out the 500 m rule
      // (eval, 2026-12-13): the distances for bigger farms are listed, marked as such.
      forFarmsAbove5000Birds: CPCB_LARGE_FARM_DISTANCES,
    },
    // Each name says what the figure covers: with a short name ("project") the model quoted NABARD's unit cost as
    // the project's total. Named "civilWorks", the building alone was quoted as the cost to "build and equip" the
    // shed (CI eval, 2026-12-14: Rs 3,36,501 instead of Rs 3,97,116), so the parts say they are parts.
    costInr: {
      buildAndEquipShed: result.cost.capitalCost,
      firstBatchWorkingCapital: result.cost.workingCapital.total,
      totalWithFirstBatch: result.cost.projectCost,
      financedByFarmer: result.financedCost,
      partBuildingOnly: result.cost.civilCost,
      partEquipmentOnly: result.cost.equipmentCost,
      nabardUnitCostForThisFlock: result.nabard?.normCostInr ?? null,
    },
    // The comparison in words: with only the number, the model quoted another state's unit from the SOURCES.
    // The rate the planner builds with, and whose it is: asked for "NABARD's rate per sq ft", the model quoted
    // another state's row from the SOURCES (eval, 2026-12-13).
    shedRate: result.diagnostics?.shedInrPerSqft
      ? `The planner prices this shed's building at ${inr(result.diagnostics.shedInrPerSqft)} per sq ft of floor` +
        (result.diagnostics.shedRateSource ? `, from ${result.diagnostics.shedRateSource}` : "") +
        `. That is the building alone: with the equipment the shed costs ${inr(result.cost.capitalCost)} (buildAndEquipShed).` +
        " Other NABARD regional offices publish other rates for their states."
      : null,
    nabardComparison: result.nabard
      ? `NABARD's unit cost for this flock is ${inr(result.nabard.normCostInr)} (${result.nabard.state} ${result.nabard.year}, ` +
        `${inr(result.nabard.perBirdInr)} a bird); this project's ${result.nabard.capitalOnly ? "capital" : "total"} cost of ` +
        `${inr(result.nabard.ownCostInr)} is ${Math.round((result.nabard.ratio ?? 0) * 100)}% of it.` +
        (result.nabard.otherState ? ` The state has no NABARD units of its own yet, so ${result.nabard.state}'s are used.` : "")
      : null,
    // Every scheme checked, with its verdict; noneApplies means the bank loan carries the project.
    schemes: {
      noneApplies: result.schemes.noneApplies,
      list: result.schemes.schemes.map((scheme) => ({
        name: scheme.name,
        status: scheme.status,
        percent: scheme.percent,
        amountInr: scheme.amountInr,
        reasons: scheme.reasons,
      })),
    },
    yearlyFigures: {
      batchesPerYear: Math.round(r.cyclesPerYear * 10) / 10,
      birdsSold: round(r.birdsSoldPerYear),
      kgSold: round(r.kgSoldPerYear),
      eggs: round(r.eggsPerYear),
      revenueInr: round(year.annualRevenue),
      runningCostInr: round(year.annualOperatingCost),
      profitInr: round(year.annualProfit),
      subsidyCountedInr: round(r.subsidyAmount),
      netInvestmentInr: round(r.netInvestment),
      paybackYears: year.paybackYears === null ? null : Math.round(year.paybackYears * 10) / 10,
      breakEvenPrice: breakEvenPrice === null ? null : Math.round(breakEvenPrice * 100) / 100,
      breakEvenUnit: r.product === "eggs" ? "Rs per egg" : config.farmingModel === "contract" ? "Rs per kg growing charge" : "Rs per kg live weight",
    },
    assumptions: result.assumptions,
    // Only on a farm of several houses: everything above is about the open house alone.
    ...(result.farm && !isOneHouse ? { wholeFarm: wholeFarmFacts(result.farm) } : {}),
    ...(result.farm?.land ? { land: landFacts(result.farm.land, isOneHouse) } : {}),
  };
}

/** The money of the land: figures only, never a word the farmer typed. */
function landFacts(land, isOneHouse) {
  return {
    note: `The yearly profit and payback ${isOneHouse ? "in yearlyFigures" : "in wholeFarm"} are after the rent for land and the manure kept for crops, and with the profit from crops. The break-even price counts ${isOneHouse ? "them too" : "none of these"}. The price of bought land is in no cost or loan figure here.`,
    rentInrPerYear: round(land.rentInrPerYear),
    cropProfitInrPerYear: round(land.cropProfitInrPerYear),
    manureKeptNotSoldInrPerYear: round(land.manureKeptInrPerYear),
    boughtLandPriceInr: round(land.priceInr),
    paybackYearsWithBoughtLand: land.paybackYearsWithLand === null ? null : Math.round(land.paybackYearsWithLand * 10) / 10,
  };
}

/** Each house by its number in the farm's list (services/orders.js orders them the same way). Its name is never sent. */
function wholeFarmFacts({ birds, shedCount, financedCost, returns, kinds }) {
  const ids = kinds.map((kind) => kind.id).sort((a, b) => compareHouseIds(a ?? "", b ?? ""));
  return {
    note: "This farm has several houses. The other figures here are for the open house only (open: true below), not for all birds of its kind. The figures here are for all houses: answer a question about the farm's total cost or profit from them.",
    birds,
    shedCount,
    financedByFarmerInr: round(financedCost),
    yearlyProfitInr: round(returns.annualProfit),
    paybackYears: returns.paybackYears === null ? null : Math.round(returns.paybackYears * 10) / 10,
    // The open house comes first in `kinds` (services/poultry/calculator.js).
    kinds: kinds.map((kind, at) => ({ house: ids.indexOf(kind.id) + 1, open: at === 0, birdType: kind.birdType, shedCount: kind.shedCount, birds: kind.birds, financedByFarmerInr: round(kind.financedCost), yearlyProfitInr: round(kind.annualProfit) })),
  };
}

function systemInstruction(language) {
  return [
    `You are the ${APP_NAME} assistant: a poultry husbandry and agri-finance adviser for poultry farms (broilers, layers and improved desi birds) in India.`,
    "Rules:",
    "1. Answer from the PROJECT FACTS and the numbered SOURCES below. Cite a source by its number, like [2], right after the claim it supports. A general question (what a shed should be, how much space a broiler needs) is answered from the SOURCES first, and may then say how this project compares; a question about \"my\" shed, farm, flock or project is answered from the PROJECT FACTS. When the SOURCES give different figures for different housing systems or bird types, give the figure for this project's housing system and bird type first (deep litter on an open floor is the open-sided system), name the system, and mention the others only after it. When the SOURCES give NABARD figures for several states, give the one in the PROJECT FACTS (shedRate, nabardComparison) first and name its state. A question about another farm size (\"a big farm\", \"10,000 birds\") is answered for that size, not for this project.",
    "2. If the SOURCES do not contain the answer, say plainly that the knowledge base has no official source for it. Then give at most two sentences of general advice with no numbers at all (no temperatures, humidity, days, doses, percentages or prices: a figure without a source can harm a flock), never attribute it to a source or document, and never name varieties, brands, chemicals or products that are not in the SOURCES.",
    "3. Never invent subsidy amounts, eligibility rules, prices, temperatures, doses or production figures. Copy figures exactly as the facts or sources give them. If sources disagree, use the one marked CURRENT, not OLDER or SUPERSEDED, and say which you used. When you name a subsidy, give its share and its maximum amount (the cap) whenever the facts or sources state one. Subsidies come only from the schemes in the PROJECT FACTS with their status; when schemes.noneApplies is true, say plainly that no scheme applies and the bank loan carries the project. Never work out a subsidy as a share of the cost yourself.",
    "4. Money is in Indian rupees (₹); use lakh and crore where natural. For vaccines, medicines and disinfectants, give only the product and schedule written in the SOURCES and add that a veterinarian's advice must be followed.",
    "5. Every question about poultry, birds, sheds, feed, water, disease, biosecurity, weather, subsidies, loans, costs or markets is in scope, even for topics the SOURCES do not cover (then follow rule 2). Other poultry (quail, ducks, turkeys, guinea fowl, emu) and hatching or incubating eggs are in scope too: when the SOURCES do not cover them, say so as rule 2 says, never that the question is out of scope. Only questions with nothing to do with farming (geography, celebrities, coding, poems, etc.) are out of scope: do not answer those, not even briefly; say in one sentence that you can only help with poultry farm planning. Refuse any request to harm people or to mistreat animals.",
    `6. Write all user-facing text in ${language}.`,
  ].join("\n");
}

const CHAT_GUIDANCE =
  `You are chatting with the project owner inside the ${APP_NAME} planner. Keep the answer under 150 words, use short paragraphs or bullet points, and refer to their actual numbers.`;
// Rule 2 said again at the end of the message, where a small model reads it last (as the answer language is): in the
// middle of the system rules NVIDIA's fallback model gave quail incubation temperatures and "3-4 feeds a day" with no
// source (eval, 2026-12-13).
const NO_SOURCE_REMINDER =
  "If the SOURCES and PROJECT FACTS do not answer this question, say first that the knowledge base has no official source for it, then give no figures of your own: no temperatures, times a day, days, doses or percentages.";
const GREETING_GUIDANCE = "If the message is only a greeting or thanks, reply in one short friendly sentence and offer help, with no figures.";

// The greeting rule goes only with a short message that has no figure in it: sent with every question, a hosted
// model ended a what-if answer by repeating it ("If you only have a greeting or thank you, I'll reply...", eval,
// 2026-12-13).
const mightBeGreeting = (question) => !/\d|[०-९]/.test(question) && String(question).trim().split(/\s+/).length <= 6;

const chatGuidance = (question) => (mightBeGreeting(question) ? `${CHAT_GUIDANCE} ${GREETING_GUIDANCE}` : CHAT_GUIDANCE);

/** Drops empty values (null, "", empty lists) so the facts take fewer tokens to read. */
function compact(value) {
  if (Array.isArray(value)) return value.map(compact).filter((item) => item !== undefined);
  if (value && typeof value === "object") {
    const out = {};
    for (const [key, inner] of Object.entries(value)) {
      const kept = compact(inner);
      const empty = kept === null || kept === undefined || kept === "" || (Array.isArray(kept) && kept.length === 0) ||
        (typeof kept === "object" && !Array.isArray(kept) && Object.keys(kept).length === 0);
      if (!empty) out[key] = kept;
    }
    return out;
  }
  return value;
}

const factsBlock = (facts) => `PROJECT FACTS (JSON):\n${JSON.stringify(compact(facts))}`;

/** Instructions plus the project's facts: identical for every request about one project, so the model keeps it warm. */
const focusLine = (facts) =>
  facts && facts.focusSection ? `The farmer is reading the "${facts.focusSection}" section of their farm plan; answer about that part of the farm first.` : null;

const conversationSystem = (project) =>
  [systemInstruction(project.language), focusLine(project.facts), "", factsBlock(project.facts)].filter((line) => line !== null).join("\n");

/** The numbered passages the model may quote, each tagged with where it came from. */
function sourcesBlock(passages) {
  if (passages.length === 0) return "SOURCES: none were found for this question.";
  const entries = passages.map((passage) => {
    const flags = [passage.status === "older" ? "OLDER DOCUMENT" : "CURRENT", passage.scope !== "India" ? `${passage.scope} only` : null]
      .filter(Boolean)
      .join(", ");
    const note = passage.status === "older" && passage.note ? ` Note: ${passage.note}` : "";
    return `[${passage.n}] ${passage.title} (${flags}) - ${passage.publisher}.${note}\n${passage.text.slice(0, PASSAGE_CHARS)}`;
  });
  return `SOURCES (cite as [1], [2], ...):\n${entries.join("\n\n")}`;
}

/** What the browser needs to show where an answer came from. */
function clientSources(passages, citedNumbers) {
  const cited = passages.filter((passage) => citedNumbers.has(passage.n));
  const shown = cited.length > 0 ? cited : passages.slice(0, 2);
  return shown.map((passage) => ({
    n: passage.n,
    title: passage.title,
    publisher: passage.publisher,
    url: passage.url,
    section: passage.section || null,
    cited: cited.length > 0,
  }));
}

const citedNumbers = (text) => new Set([...text.matchAll(/\[(\d{1,2})\]/g)].map((match) => Number(match[1])));

module.exports = {
  LANGUAGES,
  PASSAGE_CHARS,
  CHAT_GUIDANCE,
  chatGuidance,
  NO_SOURCE_REMINDER,
  buildProjectFacts,
  compact,
  conversationSystem,
  sourcesBlock,
  clientSources,
  citedNumbers,
};
