// What the guide answers about paying for land and farming beside the sheds. services/landCostWords.js reads the
// sentence; every figure comes from the farm, the calculator, the placing rule and the shared rules, and what is
// missing is asked for. Nothing is changed here: a change is only offered, as actions with the whole new list. The
// facts are ids with numbers (all begin "cost-"); the browser words them.

const { NORMS } = require("../data/poultry/norms");
const { LAND_LIMITS, LAND_MONEY } = require("../validators/houseRules");
const { footprintsOf, landFor } = require("./bargain");
const { namedCrops, readLandCostFigures, readLandCostWish } = require("./landCostWords");
const { answerLandAsked, answerLandShort, landLimit, squareNeeded } = require("./landTalk");
const { landUnitSaid, readLandWish } = require("./landWords");
const { numbersAsDigits, tidy } = require("./spokenNumbers");
const { words } = require("./orderWords");
const { readLand: spokenLand } = require("./talk");
const { acresFed, cropWater, dripHelp, manureNutrients, pumpHours } = require("./poultry/cropPlan");
const { LAND_LOAN_BANKS, LAND_RULES, bankFit, highestRent, landLoan, landWarnings, leaseOrBuy } = require("./poultry/landCost");
const { fitOnLand, readLand } = require("./poultry/landFit");
const { manureIncomePerYear } = require("./poultry/production");
const { sectionQuantities } = require("./poultry/sections");
const { SQM_PER_ACRE } = require("./poultry/shedLayout");
const LOAN_SHARES = require("../../shared/poultry-loan.json");

/** The longest a question's words may be (validators/requestSchemas.js). */
const MAX_WORDS = 500;
/** As validators/houseRules.js takes them: pieces of land, uses of the kept ground, and the rounding allowed. */
const [MAX_PARTS, MAX_USES, SLACK_SQM] = [3, 6, 0.1];
/** Ground smaller than this is not offered for a crop. */
const LEAST_CROP_SQM = 25;

const fact = (id, values = {}) => ({ id, ...values });
const tell = (facts, more = {}) => ({ kind: "tell", facts: facts.filter(Boolean), ...more });
const round2 = (value) => Math.round(value * 100) / 100;
const sum = (items, field) => items.reduce((total, item) => total + (item[field] ?? 0), 0);
const isSame = (a, b) => Math.abs(a - b) < 1;
/** Acres to three places: 2 acres kept as 8,094 sq m are 2 acres, and cost twice the rate of one. */
const acresOf = (sqm) => Math.round((sqm / SQM_PER_ACRE) * 1000) / 1000;

/** The farm's year: every house, and the money of its land. */
const yearOf = (result) => (result.farm ?? result).returns.annualProfit;
const rentOf = (result) => result.farm?.land?.rentInrPerYear ?? 0;
const losing = (about) => yearOf(about.result) <= 0 && fact("cost-losing");

/** The land the farm has: its own setting, else what was said of it before. */
const landNow = (about, given = {}) => landFor(about.talk?.land ?? about.land ?? (given.ownSqm ? { areaSqm: given.ownSqm } : null), about.config);
const partsOf = (about) => about.config.land?.parts ?? [];
const usesOf = (about) => about.config.land?.uses ?? [];

/** What the ground still missing for these sheds is, in whole sq m; null when they fit or no land is known. */
function missingSqm(about, land) {
  if (!land || fitOnLand(land, footprintsOf(about.config)).fits) return null;
  const needSqm = squareNeeded(about.config, land, about.config);
  return needSqm !== null && needSqm > land.areaSqm ? Math.ceil(needSqm - land.areaSqm) : null;
}

/** What this much ground costs at the rate of the farm's own pieces of one kind; null when none has its figure. */
function costAt(about, kind, field, areaSqm) {
  const priced = partsOf(about).filter((part) => part.kind === kind && part[field] !== undefined);
  const acres = acresOf(sum(priced, "areaSqm"));
  return acres > 0 ? Math.round((sum(priced, field) / acres) * acresOf(areaSqm)) : null;
}

/** The farm worked out with this land in place of its own; null when the calculator refuses it. */
function withLand(about, land) {
  const calc = about.runCalculation({ ...about.config, land }, about.assumptions);
  return calc.errors ? null : calc.result;
}

/* ------------------------------ questions ------------------------------ */

const CHOICES_OF = { "land-cost-per": ["per-acre", "in-all"] };
/** A question keeps the farmer's sentence and, under it, what has been answered since. */
function ask(id, sentence, given) {
  const said = Object.keys(given).length > 0 ? `${sentence}\n${JSON.stringify(given)}` : sentence;
  if (said.length > MAX_WORDS) return tell([fact("cost-say-shorter")]);
  return { kind: "ask", question: { id, words: said, choices: (CHOICES_OF[id] ?? []).map((choice) => ({ id: choice, actions: [] })) } };
}

const within = (value, min, max) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
/** What was answered before, from the browser: only known figures, each inside its limits. */
function givenOf(line) {
  let read;
  try {
    read = JSON.parse(line ?? "{}");
  } catch {
    return {};
  }
  const { areaSqm, ownSqm, rentInrPerYear, priceInr, leaseYears, per } = read ?? {};
  const { min, max } = LAND_LIMITS.areaSqm;
  return {
    ...(within(areaSqm, min, max) ? { areaSqm } : {}),
    ...(within(ownSqm, min, max) ? { ownSqm } : {}),
    ...(within(rentInrPerYear, 0, LAND_MONEY.max) ? { rentInrPerYear } : {}),
    ...(within(priceInr, 0, LAND_MONEY.max) ? { priceInr } : {}),
    ...(within(leaseYears, 1, 99) ? { leaseYears } : {}),
    ...(per === "acre" || per === "whole" ? { per } : {}),
  };
}

const PER_ACRE = words("(?:per|each|every|an?) acre|ekri|(?:har|prati) (?:ek |acre )?(?:acre|ekar)|per-acre", "एकरी|(?:हर|प्रति|प्रत्येक|दर) (?:एक )?(?:एकड़|एकर)(?:ला|ाला|ाचे)?");
const IN_ALL = words("in all|in total|total|altogether|whole|all of it|for all|kul|ek?un|sab ka|poore ka|in-all", "कुल|एकूण|सब का|सबका|पूरे का|सगळ्याचे|सगळ्याचा|संपूर्ण");
const BARE_NUMBER = /^\D{0,3}\d[\d,]*(?:\.\d+)?\D{0,3}$/;

/** A size said in answer to a question, in sq m; null when the words are no size. */
function sizeSaid(text) {
  const land = readLand(spokenLand(text) ?? readLandWish(text)?.land);
  // Whole sq m, as a size in an order is taken.
  return land && !landLimit(land) ? Math.round(land.areaSqm) : null;
}

/** The answer to a question asked above; null when the words are no answer to it. */
function answerLandCostAsked(about) {
  const { text, question } = about;
  const [sentence = "", line] = String(question.words ?? "").split("\n");
  const wish = readLandCostWish(sentence);
  if (!wish) return null;
  // landTalk asked for the land's size: its answer, with the ways out.
  if (question.id === "land-size") {
    const size = wish.kind === "not-enough" ? sizeSaid(text) : null;
    return size ? withWaysOut(about, answerLandAsked(about), landFor({ areaSqm: size }, about.config)) : null;
  }
  const given = givenOf(line);
  let more = null;
  if (question.id === "land-cost-area" || question.id === "land-cost-own") {
    const size = sizeSaid(text);
    if (size) more = question.id === "land-cost-area" ? { areaSqm: size } : { ownSqm: size };
  } else if (question.id === "land-cost-money") {
    const kind = wish.kind.endsWith("buy") ? "buy" : "lease";
    const read = readLandCostFigures(kind, text);
    const amount = kind === "buy" ? "priceInr" : "rentInrPerYear";
    if (read?.[amount] !== undefined) {
      const per = read.rentPer ?? read.pricePer;
      more = { [amount]: read[amount], ...(per ? { per } : {}), ...(read.leaseYears ? { leaseYears: read.leaseYears } : {}) };
    } else if (read?.moneyUnclear) return ask(question.id, sentence, given);
  } else if (question.id === "land-cost-per") {
    const said = tidy(text);
    const found = [["acre", PER_ACRE], ["whole", IN_ALL]].filter(([, pattern]) => said.search(pattern) !== -1);
    if (found.length === 1 && said.length <= 60) more = { per: found[0][0] };
  } else return null;
  if (more) return answerWish(about, wish, sentence, { ...given, ...more });
  // A number with nothing to say what it counts: asked again.
  return BARE_NUMBER.test(numbersAsDigits(text)) ? ask(question.id, sentence, given) : null;
}

/* ------------------------------ lease and buy: offered ------------------------------ */

function lawFacts(about, parts) {
  const names = new Map((about.result.schemes?.schemes ?? []).map((scheme) => [scheme.id, scheme.name]));
  const shedLoanYears = about.loan && about.loan.loanSharePct > 0 ? about.loan.tenureYears : undefined;
  return landWarnings({ parts, state: about.config.state, shedLoanYears, schemes: about.result.schemes?.schemes }).map(({ id, vars }) => {
    const source = LAND_RULES.find((rule) => rule.id === vars.rule)?.source;
    return fact("cost-warn", { ...vars, warn: id, ...(vars.scheme ? { scheme: names.get(vars.scheme) ?? vars.scheme } : {}), ...(source ? { source: source.document, verified: source.verified } : {}) });
  });
}

function offerPiece(about, wish, sentence, given) {
  const isHeld = wish.kind.startsWith("has-");
  const kind = wish.kind.endsWith("buy") ? "buy" : "lease";
  const [amountKey, perKey] = kind === "lease" ? ["rentInrPerYear", "rentPer"] : ["priceInr", "pricePer"];
  const areaSqm = given.areaSqm ?? wish.areaSqm;
  if (areaSqm === undefined) return ask("land-cost-area", sentence, given);
  const amount = given[amountKey] ?? wish[amountKey];
  if (amount === undefined) return ask("land-cost-money", sentence, given);
  // Of one acre, the rate and the whole are the same; of any other ground, words that name neither are asked about.
  const per = given.per ?? (given[amountKey] !== undefined ? undefined : wish[perKey]);
  if (!per && !isSame(areaSqm, SQM_PER_ACRE)) return ask("land-cost-per", sentence, given);
  const total = Math.round(per === "acre" ? amount * acresOf(areaSqm) : amount);
  if (total > LAND_MONEY.max) return tell([fact("cost-money-too-big")]);

  const land = landNow(about, given);
  if (!land) return ask("land-cost-own", sentence, given);
  const parts = partsOf(about);
  if (parts.length >= MAX_PARTS) return tell([fact("cost-parts-full", { max: MAX_PARTS })]);
  const years = given.leaseYears ?? wish.leaseYears;
  const part = { kind, areaSqm, [amountKey]: total, ...(kind === "lease" && years ? { leaseYears: years } : {}) };
  if (isHeld) {
    if (parts.some((each) => each.kind === kind && isSame(each.areaSqm, areaSqm) && each[amountKey] === total)) return tell([fact("cost-part-already")]);
    if (sum(parts, "areaSqm") + areaSqm > land.areaSqm + SLACK_SQM) return tell([fact("cost-parts-over", { haveSqm: land.areaSqm })]);
  }
  const areaAfter = isHeld ? land.areaSqm : round2(land.areaSqm + areaSqm);
  if (areaAfter > LAND_LIMITS.areaSqm.max) return tell([fact("land-too-big", { acres: 500 })]);

  const list = [...parts, part];
  const isNewArea = !about.config.land || areaAfter !== about.config.land.areaSqm;
  const { lengthM, widthM, ...rest } = land;
  const next = { ...rest, ...(isNewArea ? {} : { lengthM, widthM }), areaSqm: areaAfter, parts: list };
  const after = withLand(about, next);
  if (!after) return tell([fact("cost-no-figure")]);
  const offer = [...(isNewArea ? [{ action: "landArea", to: round2(areaAfter) }] : []), { action: "landParts", to: list }];
  return tell(
    [
      losing(about),
      fact(isHeld ? "cost-had-part" : "cost-add-part", { kind, areaSqm, amountInr: total, ...(years && kind === "lease" ? { years } : {}), totalSqm: areaAfter }),
      fact("cost-year-after", { beforeInr: yearOf(about.result), yearInr: yearOf(after) }),
      kind === "buy" && fact("cost-price-apart"),
      ...(kind === "lease" ? lawFacts(about, list) : []),
    ],
    { offer }
  );
}

/* ------------------------------ a crop: offered ------------------------------ */

/** The most ground that can be kept with every shed still placed; what is kept now when the sheds do not fit as it is. */
function mostKept(land, houses) {
  const kept = land.reservedSqm ?? 0;
  const fits = (reservedSqm) => fitOnLand({ ...land, reservedSqm }, houses).fits;
  if (!fits(kept)) return kept;
  let [low, high] = [kept, land.areaSqm];
  if (fits(high)) return high;
  for (let i = 0; i < 30 && high - low > 0.5; i++) {
    const middle = (low + high) / 2;
    if (fits(middle)) low = middle;
    else high = middle;
  }
  return low;
}

function offerCrop(about, wish, sentence, given) {
  const areaSqm = given.areaSqm ?? wish.areaSqm;
  if (areaSqm === undefined) return ask("land-cost-area", sentence, given);
  const land = landNow(about, given);
  if (!land) return ask("land-cost-own", sentence, given);
  const uses = usesOf(about);
  if (uses.length >= MAX_USES) return tell([fact("cost-uses-full", { max: MAX_USES })]);
  const crop = wish.crop ?? undefined;
  if (wish.kind === "has-crop" && uses.some((use) => use.kind === "crop" && use.crop === crop && isSame(use.areaSqm, areaSqm))) return tell([fact("cost-crop-already", { crop: crop ?? wish.said, areaSqm })]);

  const kept = land.reservedSqm ?? 0;
  const used = sum(uses, "areaSqm");
  const room = Math.max(0, mostKept(land, footprintsOf(about.config)) - used);
  const offered = areaSqm <= room + SLACK_SQM ? areaSqm : Math.floor(room);
  const fits = fitOnLand(land, footprintsOf(about.config)).fits;
  if (offered < Math.min(LEAST_CROP_SQM, areaSqm)) return tell([fact("cost-no-room", { areaSqm }), !fits && fact("now-misfit")]);

  const use = { kind: "crop", areaSqm: offered, ...(crop ? { crop } : {}), ...(wish.irrigation ? { irrigation: wish.irrigation } : {}) };
  const reserved = Math.min(land.areaSqm, Math.max(kept, Math.ceil((used + offered) * 100 - 1e-6) / 100));
  const offer = [
    ...(about.config.land ? [] : [{ action: "landArea", to: land.areaSqm }]),
    ...(reserved > kept ? [{ action: "landReserved", to: reserved }] : []),
    { action: "landUses", to: [...uses, use] },
  ];
  const water = cropWater(use);
  return tell(
    [
      offered < areaSqm && fact("cost-less-room", { askedSqm: areaSqm, areaSqm: offered }),
      fact("cost-add-crop", { crop: crop ?? wish.said, areaSqm: offered, ...(wish.irrigation ? { irrigation: wish.irrigation } : {}) }),
      reserved > kept && fact("cost-kept", { sqm: reserved, fromSqm: kept }),
      water ? fact("cost-water-crop", { crop, areaSqm: offered, litresDay: Math.round(water.litresPerDay), litresSeason: Math.round(water.litresPerSeason) }) : fact("cost-crop-nofigure", { crop: wish.said }),
      water?.noFigureForMethod && fact("cost-water-method"),
      fact("cost-crop-profit"),
    ],
    { offer }
  );
}

/* ------------------------------ questions about the farm ------------------------------ */

/** The ways out of a land that is too small, beside what landTalk says of it (design LC section 4). */
function notEnough(about, sentence) {
  const read = readLandWish(sentence);
  const wish = read?.kind === "land-short" ? read : null;
  const land = landFor(wish?.land ?? about.talk?.land ?? about.land, about.config);
  if (!land && !wish) return ask("land-cost-size", sentence, {});
  // The one answer: what landTalk says of a land that is short, with the ways of getting more ground put to it.
  return withWaysOut(about, answerLandShort(about, wish, sentence), land);
}

/** The ways out of LC section 4 side by side, each with the profit it leaves; nothing is chosen for the farmer. */
function withWaysOut(about, base, land) {
  if (!base?.facts || !land || landLimit(land)) return base;
  const missing = missingSqm(about, land);
  const facts = [losing(about), ...base.facts];
  if (missing) {
    const [first] = base.proposals ?? [];
    const year = yearOf(about.result);
    const rent = costAt(about, "lease", "rentInrPerYear", missing);
    const price = costAt(about, "buy", "priceInr", missing);
    facts.push(
      fact("cost-ways", { areaSqm: missing }),
      first && fact("cost-way-fewer", { birds: first.figures.birds, yearInr: first.figures.annualProfitInr }),
      rent === null ? fact("cost-need-rent", { areaSqm: missing }) : fact("cost-way-lease", { areaSqm: missing, amountInr: rent, yearInr: year - rent }),
      price === null ? fact("cost-need-price", { areaSqm: missing }) : fact("cost-way-buy", { areaSqm: missing, amountInr: price, yearInr: year })
    );
  }
  return { ...base, facts: facts.filter(Boolean) };
}

function leaseOrBuyAnswer(about) {
  const land = landNow(about);
  const areaSqm = missingSqm(about, land) ?? SQM_PER_ACRE;
  const rent = costAt(about, "lease", "rentInrPerYear", areaSqm);
  const price = costAt(about, "buy", "priceInr", areaSqm);
  const loan = partsOf(about).find((part) => part.kind === "buy" && part.loan)?.loan;
  const lease = partsOf(about).find((part) => part.kind === "lease" && part.leaseYears);
  const years = loan?.tenureYears ?? lease?.leaseYears;
  const compared = leaseOrBuy({ areaSqm, rentInrPerYear: rent ?? undefined, priceInr: price ?? undefined, loan, years });
  const sides = ["lease", "buy"].filter((side) => compared[side]).map((side) => fact(`cost-compare-${side}`, { areaSqm, years: compared.years, atStartInr: Math.round(compared[side].atStart), perYearInr: Math.round(compared[side].perYear), inAllInr: Math.round(compared[side].inAll) }));
  const wanted = partsOf(about).filter((part) => part.kind === "lease");
  return tell([
    losing(about),
    ...sides,
    rent === null && fact("cost-need-rent", { areaSqm }),
    price === null && fact("cost-need-price", { areaSqm }),
    !years && (rent !== null || price !== null) && fact("cost-need-years"),
    ...lawFacts(about, wanted.length > 0 ? wanted : [{ kind: "lease" }]).filter((each) => each.warn !== "lease-years-missing"),
  ]);
}

function loanAnswer(about) {
  const bought = partsOf(about).filter((part) => part.kind === "buy" && part.priceInr > 0);
  const part = bought.find((each) => each.loan) ?? bought[0];
  const figures = part ? landLoan(part) : null;
  const asked = figures
    ? { loanInr: figures.loanAmount, years: figures.terms.tenureYears, moratoriumMonths: figures.terms.moratoriumMonths, marginPct: 100 - figures.terms.loanSharePct, frequency: figures.terms.frequency }
    : {};
  const banks = LAND_LOAN_BANKS.flatMap((bank) => {
    const { problems, notChecked } = bankFit(bank.id, asked);
    return [
      fact("cost-bank", { name: bank.name, maxInr: bank.maxInr, marginPct: bank.marginPct, freeInr: bank.noMarginUpToInr, minYears: bank.minYears, maxYears: bank.maxYears, months: bank.maxHolidayMonths }),
      // Without a loan to look at, nothing was judged and no line may sound as if it was.
      fact("cost-bank-check", { name: bank.name, problems, notChecked, judged: Boolean(figures) }),
    ];
  });
  return tell([
    fact("cost-loan-separate"),
    figures && fact("cost-loan-figures", { priceInr: part.priceInr, loanInr: Math.round(figures.loanAmount), marginInr: Math.round(figures.margin), installmentInr: Math.round(figures.installment), frequency: figures.terms.frequency }),
    !part && fact("cost-loan-need-price"),
    part && !figures && fact("cost-loan-need-terms"),
    ...banks,
    fact("cost-bank-ask"),
  ]);
}

/** A year's instalments of the sheds' loan, in a year after the moratorium; null when the terms cannot be. */
function shedInstalments(about) {
  const cost = (about.result.farm ?? about.result).financedCost;
  if (!(about.loan?.loanSharePct > 0)) return 0;
  const found = leaseOrBuy({ areaSqm: 1, priceInr: cost, loan: about.loan });
  return found.buy ? found.buy.perYear : null;
}

function highestRentAnswer(about) {
  const instalments = shedInstalments(about);
  const profit = yearOf(about.result) + rentOf(about.result);
  // The highest rent of one acre's worth of ground is the highest rent in all.
  const inAll = highestRent({ annualProfitBeforeRent: profit, shedInstalmentsPerYear: instalments, areaSqm: SQM_PER_ACRE });
  if (inAll === null) return tell([fact("cost-no-figure")]);
  const basis = fact("cost-rent-basis", { yearInr: Math.round(profit), instalmentInr: Math.round(instalments) });
  if (inAll === 0) return tell([fact("cost-rent-none"), basis]);
  const leased = sum(partsOf(about).filter((part) => part.kind === "lease"), "areaSqm") || missingSqm(about, landNow(about));
  const perAcre = leased ? highestRent({ annualProfitBeforeRent: profit, shedInstalmentsPerYear: instalments, areaSqm: leased }) : null;
  return tell([
    leased ? fact("cost-rent-acre", { amountInr: Math.floor(perAcre), areaSqm: leased, totalInr: Math.floor(inAll) }) : fact("cost-rent-total", { totalInr: Math.floor(inAll) }),
    basis,
    rentOf(about.result) > 0 && fact("cost-rent-now", { amountInr: rentOf(about.result) }),
  ]);
}

/** Every house with its own result. */
const housesOf = (about) => about.kinds ?? [{ config: about.config, result: about.result }];

function cropWaterAnswer(about, sentence) {
  const named = namedCrops(sentence);
  const own = usesOf(about).filter((use) => use.kind === "crop" && use.crop);
  let uses = own;
  if (named.crops.length > 0) {
    uses = named.crops.flatMap((crop) => {
      const held = own.filter((use) => use.crop === crop);
      return !named.areaSqm && held.length > 0 ? held : [{ kind: "crop", crop, areaSqm: named.areaSqm ?? SQM_PER_ACRE }];
    });
  }
  const birds = housesOf(about).reduce((total, { config, result }) => total + sectionQuantities(result, config).water.litresPerDay, 0);
  let crops = 0;
  let isOtherMethod = false;
  const facts = uses.map((use) => {
    const water = cropWater(use);
    if (!water) return fact("cost-crop-nofigure", { crop: use.crop });
    crops += water.litresPerDay;
    isOtherMethod ||= water.noFigureForMethod;
    return fact("cost-water-crop", { crop: use.crop, areaSqm: use.areaSqm, litresDay: Math.round(water.litresPerDay), litresSeason: Math.round(water.litresPerSeason) });
  });
  const total = crops + birds;
  const perHour = about.config.land?.waterLitresPerHour;
  const hours = pumpHours(total, perHour);
  return tell([
    uses.length === 0 && fact("cost-no-crop"),
    ...facts,
    fact("cost-water-birds", { litresDay: Math.round(birds) }),
    crops > 0 && fact("cost-water-total", { litresDay: Math.round(total) }),
    crops > 0 && isOtherMethod && fact("cost-water-method"),
    crops > 0 && fact("cost-water-rain"),
    hours === null ? fact("cost-need-pump") : fact(hours > 24 ? "cost-pump-over" : "cost-pump", { litresHour: perHour, hours: Math.round(hours * 10) / 10 }),
  ]);
}

function manureAnswer(about, sentence) {
  const houses = housesOf(about);
  // At Rs 1,000 a tonne a year's manure income is its weight in kg.
  const kg = houses
    .filter(({ config }) => config.birdType.startsWith("layer"))
    .reduce((total, { config, result }) => total + manureIncomePerYear({ birdType: config.birdType, flockSize: result.flock.birds, assumptions: { ...result.assumptions, manureInrPerTonne: 1000 } }), 0);
  const notCounted = houses.some(({ config }) => !config.birdType.startsWith("layer"));
  const advice = [fact("cost-manure-compost"), fact("cost-manure-raw")];
  if (!(kg > 0)) return tell([fact("cost-manure-none"), ...advice]);
  const nutrients = manureNutrients(kg);
  const source = NORMS.sources[NORMS.birdTypes["layer-cage"].sources?.manureKgPerBirdPerWeek];
  const crops = namedCrops(sentence).crops;
  const planted = crops.length > 0 ? crops : usesOf(about).map((use) => use.crop).filter(Boolean);
  const crop = planted.find((id) => acresFed(nutrients, id)) ?? "maize";
  const fed = acresFed(nutrients, crop);
  const share = about.config.land?.manureToCropsPct ?? 0;
  return tell([
    fact("cost-manure", { tonnes: Math.round(kg / 100) / 10, n: Math.round(nutrients.n), p: Math.round(nutrients.p2o5), k: Math.round(nutrients.k2o), verified: source?.verified === true }),
    notCounted && fact("cost-manure-part"),
    fed && fact("cost-manure-acres", { crop, areaSqm: fed.acres * SQM_PER_ACRE, short: fed.short }),
    planted.some((id) => id !== crop) && fact("cost-manure-dose"),
    fact("cost-manure-share", { pct: share }),
    ...advice,
  ]);
}

function dripAnswer(about) {
  const leases = partsOf(about).filter((part) => part.kind === "lease");
  const known = leases.map((part) => part.leaseYears).filter(Boolean);
  const lease = leases.length === 0 ? undefined : { years: known.length === leases.length ? Math.min(...known) : undefined };
  const areaSqm = sum(usesOf(about).filter((use) => use.kind === "crop"), "areaSqm") || SQM_PER_ACRE;
  const [small, other] = [true, false].map((isSmall) => dripHelp({ small: isSmall, areaSqm, lease }));
  // Without the years of a lease no share is shown.
  if (small.blockedBy === "lease-unknown") return tell([fact("cost-drip-years")]);
  if (small.blockedBy === "lease") return tell([fact("cost-drip-lease", { years: lease.years })]);
  return tell([fact("cost-drip", { small: small.percent, other: other.percent, leased: leases.length > 0 })]);
}

function besideAnswer(about, sentence) {
  const land = landNow(about);
  if (!land) return ask("land-cost-size", sentence, {});
  const problem = landLimit(land);
  if (problem) return tell([problem]);
  const houses = footprintsOf(about.config);
  const kept = land.reservedSqm ?? 0;
  const undecided = Math.max(0, kept - sum(usesOf(about), "areaSqm"));
  return tell([
    !fitOnLand(land, houses).fits && fact("now-misfit"),
    fact("cost-beside", { keptSqm: kept, undecidedSqm: undecided, moreSqm: Math.max(0, Math.floor(mostKept(land, houses) - kept)) }),
    fact("cost-beside-say"),
  ]);
}

/* ------------------------------ the answer ------------------------------ */

function byKind(about, wish, sentence, given) {
  switch (wish.kind) {
    case "lease":
    case "buy":
    case "has-lease":
    case "has-buy":
      return offerPiece(about, wish, sentence, given);
    case "crop":
    case "has-crop":
      return offerCrop(about, wish, sentence, given);
    case "not-enough":
      return given.ownSqm ? notEnough({ ...about, land: { areaSqm: given.ownSqm } }, sentence) : notEnough(about, sentence);
    case "lease-or-buy":
      return leaseOrBuyAnswer(about);
    case "land-loan":
      return loanAnswer(about);
    case "highest-rent":
      return highestRentAnswer(about);
    case "crop-water":
      return cropWaterAnswer(about, sentence);
    case "manure-crops":
      return manureAnswer(about, sentence);
    case "drip-help":
      return dripAnswer(about);
    case "farm-beside":
      return besideAnswer(given.ownSqm ? { ...about, land: { areaSqm: given.ownSqm } } : about, sentence);
    default:
      return null;
  }
}

/** The loan terms of the sheds, with the usual ones for what was not sent (src/lib/loan.ts poultryLoanTerms). */
function loanOf({ config, loanTerms }) {
  const { birdType } = config;
  const [interestPct, tenureYears, moratoriumMonths] = birdType === "desi" ? [12, 5, 0] : birdType.startsWith("layer") ? [12.5, 8, 12] : [12.5, 7, 0];
  return { loanSharePct: LOAN_SHARES.loanSharePct[birdType], interestPct, tenureYears, moratoriumMonths, frequency: "monthly", ...loanTerms };
}

/** Areas said in guntha, square feet or acres are told back in that unit. */
function answerWish(about, wish, sentence, given) {
  const found = byKind({ ...about, loan: loanOf(about) }, wish, sentence, given);
  const unit = landUnitSaid(sentence);
  if (!found?.facts || !unit) return found;
  return { ...found, facts: found.facts.map((each) => (Object.keys(each).some((key) => /[sS]qm$/.test(key)) ? { ...each, unit } : each)) };
}

/** What the words ask about paying for land or farming beside the sheds; null when they ask something else. */
function answerLandCost(about) {
  const wish = readLandCostWish(about.text);
  return wish && answerWish(about, wish, about.text.trim().replace(/\s*\n\s*/g, " "), {});
}

module.exports = { answerLandCost, answerLandCostAsked };
