/* =====================================================
   REQUEST BODY SCHEMAS (zod)
   Location: backend/validators/requestSchemas.js

   The shape of what clients may send to the routes that store data or reach the model. The planner
   configuration itself keeps its own rule set (configValidator.js), whose field-by-field messages the UI shows.
===================================================== */

const { z } = require("zod");
const { readLand } = require("../services/poultry/landFit");
const { HOUSE_FIELDS, LAND_FIELDS, LAND_LIMITS, LOAN_FREQUENCIES, LOAN_RULES, MAX_HOUSES, MAX_HOUSE_NO, PLACE_FIELDS, cleanHouseName, houseIdProblem, isHouseId, isPlain, landProblem, normalizeFarmLand, pick } = require("./houseRules");

const MAX_NAME_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_CHAT_TURNS = 20; // accepted from the client
const MAX_MESSAGE_CHARS = 2000;
const CONFIG_TYPES = ["poultry"];

/** The first problem, as a sentence for the client. */
const firstIssue = (error) => error.issues[0]?.message || "Invalid request";

/* ------------------------------------ prices and rates ------------------------------------ */

// Only for what is no number: a number out of range keeps the message of its own check.
const finite = z.number({ error: (issue) => (issue.code === "invalid_type" ? "Must be a number" : undefined) }).finite();

// Every editable planning assumption (backend/services/poultry/production.js). Unknown keys are dropped.
const POULTRY_ASSUMPTION_FIELDS = [
  "rearingDays", "cleaningDays", "mortalityPct", "saleWeightKg", "fcr", "labourInrPerBird", "otherCostInrPerBird",
  "manureInrPerBird", "gunnyBagsInrPerBird", "insurancePctOfChickCost", "chickInr", "feedInrPerKg", "vaccineInrPerBird",
  "saleInrPerKg", "growingChargeInrPerKg", "subsidyInr", "growerWeeks", "layingWeeks", "chicksPerLayerHoused",
  "layingMortalityPct", "eggsPerHen", "growerFeedKgPerBird", "layingFeedKgPerBird", "growerManureKgPerWeek",
  "layerManureKgPerWeek", "labourInrPerMonth", "labourBirdsPerWorker", "eggInr", "culledBirdInr", "manureInrPerTonne",
];
const PERCENT_FIELDS = ["mortalityPct", "layingMortalityPct", "insurancePctOfChickCost"];

const poultryAssumptions = z
  .object(
    Object.fromEntries(
      POULTRY_ASSUMPTION_FIELDS.map((field) => {
        const max = PERCENT_FIELDS.includes(field) ? 100 : 100_000_000;
        const outside = `${field} must be between 0 and ${max}`;
        return [field, finite.min(0, outside).max(max, outside).optional()];
      })
    )
  )
  .default({});

/* ---------------------------- saved configurations ---------------------------- */

const shortText = z.string().trim().max(80);
const dimension = z.number().finite().min(0).max(10_000);

/** What tells one house from another; farms from before houses had ids are saved without. */
const houseLabel = {
  id: z.string().refine(isHouseId, "A house id must be 1 to 8 letters and digits"),
  // Cut to its longest and cleaned; a name of nothing is dropped.
  name: z.string({ error: "The name of a house must be text" }).max(MAX_DESCRIPTION_LENGTH).transform(cleanHouseName),
};

/** The farmer's land (src/types/land.ts FarmLand); the area follows from two known sides. */
const landSide = z.number().min(LAND_LIMITS.side.min).max(LAND_LIMITS.side.max).optional();
const savedLand = z
  .object({ areaSqm: z.number().min(LAND_LIMITS.areaSqm.min).max(LAND_LIMITS.areaSqm.max), lengthM: landSide, widthM: landSide, reservedSqm: z.number().min(0).max(LAND_LIMITS.areaSqm.max).optional(),
    // Lists and figures that landProblem alone reads: it counts a list before looking into it.
    parts: z.unknown().optional(), uses: z.unknown().optional(), manureToCropsPct: z.unknown().optional(), waterLitresPerHour: z.unknown().optional() })
  .superRefine((land, context) => {
    const problem = landProblem(land);
    if (problem) context.addIssue({ code: "custom", message: problem });
  })
  .transform((land) => (landProblem(land) ? land : normalizeFarmLand(land)));

/** Another house of the same farm (src/types/farm.ts ShedGroup). */
const savedGroup = z
  .object({
    ...houseLabel,
    length: dimension,
    width: dimension,
    eavesHeight: dimension,
    ridgeHeight: dimension,
    housingSystem: shortText,
    roofType: shortText,
    frameMaterial: shortText,
    roofSheet: shortText,
    sideWalls: shortText,
    entry: shortText,
    birdType: shortText,
    stockingDensity: dimension.nullable(),
    cageTiers: z.number().int().min(2).max(4),
    shedCount: z.number().int().min(1).max(50),
    feedingSystem: shortText,
    farmingModel: shortText,
    prices: poultryAssumptions.unwrap(),
  })
  .partial();

/**
 * A saved setup may be incomplete (a draft), so every field is optional, but each one that is present must have
 * the right type and a sane size. Unknown keys are dropped, so nothing else ends up in the database.
 */
const savedConfig = z
  .object(
    {
      ...houseLabel,
      length: dimension,
      width: dimension,
      eavesHeight: dimension,
      ridgeHeight: dimension,
      housingSystem: shortText,
      roofType: shortText,
      frameMaterial: shortText,
      roofSheet: shortText,
      sideWalls: shortText,
      entry: shortText,
      birdType: shortText,
      stockingDensity: dimension.nullable(),
      cageTiers: z.number().int().min(2).max(4),
      shedCount: z.number().int().min(1).max(50),
      feedingSystem: shortText,
      farmingModel: shortText,
      beneficiaryCategory: shortText,
      state: shortText,
      stateName: shortText,
      district: shortText,
      land: savedLand,
      // The highest number a house of this farm has had, so that a new one never takes the id of one that has gone.
      lastHouseNo: z.number().int().min(1).max(MAX_HOUSE_NO),
      others: z.array(savedGroup).max(MAX_HOUSES - 1, `A farm can have at most ${MAX_HOUSES} houses`),
      // The farmer's own words about the farm, kept with it so that no column has to be added.
      description: z.string().trim().max(MAX_DESCRIPTION_LENGTH),
      // The farmer's own prices and loan terms; what is missing follows the usual ones.
      assumptions: poultryAssumptions.unwrap(),
      loanTerms: z.object({
        ...Object.fromEntries(Object.entries(LOAN_RULES).map(([field, { min, max }]) => [field, finite.min(min).max(max)])),
        frequency: z.enum(LOAN_FREQUENCIES),
      }),
    },
    { error: (issue) => (issue.input === undefined ? "Configuration payload is required" : "Configuration payload must be an object") }
  )
  .partial()
  .superRefine((config, context) => {
    const ids = [config, ...(config.others ?? [])].map((each) => each.id).filter((id) => id !== undefined);
    const problem = houseIdProblem(ids);
    if (problem) context.addIssue({ code: "custom", message: problem, path: ["id"] });
  });

const configurationName = z
  .string({ error: "Configuration name is required" })
  .transform((value) => value.trim().replace(/\s+/g, " ").slice(0, MAX_NAME_LENGTH))
  .pipe(z.string().min(1, "Configuration name is required"));

const saveConfigurationBody = z.object({
  // Given by the app for a farm it saves by itself: always a new farm, whatever its name.
  id: z.uuid().optional(),
  name: configurationName,
  config: savedConfig,
  configType: z.enum(CONFIG_TYPES, { error: "Configuration type is invalid" }).default("poultry"),
});

/** Autosave of an open farm. */
const configurationDesignBody = z.object({
  config: savedConfig,
  baseUpdatedAt: z.iso.datetime().nullable().optional(),
});

/** Renaming a farm or changing its description; an empty description removes it. */
const configurationDetailsBody = z.object({
  name: configurationName,
  description: z.string({ error: "Description must be text" }).trim().max(MAX_DESCRIPTION_LENGTH, "Description is too long"),
});

/** Ids are UUIDs; anything else cannot exist, so the route answers 404 without a database query. */
const configurationId = z.uuid();

/* ------------------------------------ AI ------------------------------------ */

const chatMessage = z.object({
  // Anything that is not the assistant is the user: the client only ever sends these two.
  role: z.enum(["user", "assistant"]).catch("user"),
  content: z
    .string({ error: "Message content must be text" })
    .transform((value) => value.trim().slice(0, MAX_MESSAGE_CHARS))
    .pipe(z.string().min(1, "Message content is required")),
});

/** The last MAX_CHAT_TURNS turns of a conversation that ends with the user. Older turns are not checked. */
const chatMessages = z
  .array(z.unknown(), { error: "Messages must be a list" })
  .min(1, "A conversation ending with a user message is required")
  .transform((messages) => messages.slice(-MAX_CHAT_TURNS))
  .pipe(z.array(chatMessage))
  .refine((turns) => turns[turns.length - 1].role === "user", "A conversation ending with a user message is required");

/** The interface language; anything unknown falls back to English. */
const locale = z.enum(["en", "hi", "mr"]).catch("en");

/** The farm section the farmer is reading when they ask the AI; anything unknown is dropped. */
const sectionId = z.enum(["sheds", "water", "feed", "chickens", "manure", "climate", "money"]).optional().catch(undefined);

/* ------------------------------------ poultry ------------------------------------ */

/** The fields of a farm that are numbers and words, as a message names them. */
const SHED_NUMBERS = { length: "Length", width: "Width", eavesHeight: "Eaves height", ridgeHeight: "Ridge height", shedCount: "Number of sheds", stockingDensity: "Stocking density", cageTiers: "Cage tiers" };
const SHED_WORDS = {
  birdType: "Bird type", housingSystem: "Housing system", roofType: "Roof type", frameMaterial: "Frame", roofSheet: "Roof sheet", sideWalls: "Side walls", entry: "Entry",
  feedingSystem: "Feeding system", farmingModel: "Farming model", beneficiaryCategory: "Beneficiary category", state: "State", stateName: "State", district: "District",
};
const MAX_NUMBER_CHARS = 20;
const MAX_WORD_CHARS = 80;
const isLongOrList = (value, longest) => (typeof value === "string" ? value.length > longest : typeof value === "object" && value !== null);

/** What must never reach the calculator from one house, or null: long text, a list or an object where a value belongs. */
function valueProblem(shed) {
  const number = Object.keys(SHED_NUMBERS).find((field) => isLongOrList(shed[field], MAX_NUMBER_CHARS));
  if (number) return `${SHED_NUMBERS[number]} must be a number`;
  const word = Object.keys(SHED_WORDS).find((field) => isLongOrList(shed[field], MAX_WORD_CHARS));
  return word ? `${SHED_WORDS[word]} selection is invalid` : null;
}

/** The other houses with their known fields and prices, or what is wrong with them. */
function readOthers(others) {
  if (!Array.isArray(others)) return { problem: "The other houses must be a list" };
  // Counted before any of it is read.
  if (others.length + 1 > MAX_HOUSES) return { problem: `A farm can have at most ${MAX_HOUSES} houses` };
  const read = [];
  for (const each of others) {
    if (!isPlain(each) || !isPlain(each.prices ?? {})) return { problem: "Each house must have its own settings" };
    const house = pick(each, HOUSE_FIELDS);
    const problem = valueProblem(house);
    if (problem) return { problem };
    // A price that cannot be is left out, and the usual one is used: a farm shared or saved long ago still opens.
    const known = poultryAssumptions.unwrap().shape;
    const prices = Object.fromEntries(Object.entries(pick(each.prices ?? {}, POULTRY_ASSUMPTION_FIELDS)).filter(([field, price]) => known[field].safeParse(price).success));
    read.push({ ...house, prices });
  }
  return { read };
}

/**
 * A farm sent to be worked out. Only the fields it is worked out from get through, and none as a value that could
 * keep the server busy; the calculator then checks the values field by field. Short text such as "30" is a number.
 */
const unread = z.unknown().optional();
const farmConfig = z
  .object(Object.fromEntries([...HOUSE_FIELDS, ...PLACE_FIELDS, "land", "others"].map((field) => [field, unread])), { error: "A shed configuration is required" })
  .transform((config, context) => {
    const { others, land, ...own } = config;
    const { read, problem } = others === undefined || others === null ? {} : readOthers(others);
    const wrong = problem ?? valueProblem(own);
    if (wrong) {
      context.addIssue({ code: "custom", message: wrong });
      return z.NEVER;
    }
    // Land that is no land is passed on as it is, for the calculator to refuse in its own words.
    return { ...own, ...(land === undefined ? {} : { land: isPlain(land) ? pick(land, LAND_FIELDS) : land }), ...(read ? { others: read } : {}) };
  });

const poultryCalculateRequest = z.object({
  config: farmConfig,
  assumptions: poultryAssumptions,
  bankFinanced: z.boolean().default(true),
});

// Item 13: the farm and one change to compare it with. Options are checked by the calculation itself.
const amountOfLand = z.number().finite().positive().max(40_000_000).optional();
/** Ground kept for other uses: a part of the land, never more. */
const keptGround = z.number().finite().min(0).max(40_000_000).optional();
const keptWithinLand = [(land) => !(land?.reservedSqm > (readLand(land)?.areaSqm ?? Infinity)), "The land kept for other use must be a part of the land"];
const designOption = z.string().trim().min(1).max(40).optional();
const farmBargainRequest = z.object({
  text: z.string({ error: "Say what you would like to change" }).trim().min(1, "Say what you would like to change").max(500),
  config: farmConfig,
  assumptions: poultryAssumptions,
  land: z.object({ acres: amountOfLand, guntha: amountOfLand, areaSqm: amountOfLand, lengthM: amountOfLand, widthM: amountOfLand, reservedSqm: keptGround }).refine(...keptWithinLand).nullable().optional(),
});

// The guide's open question goes back and forth with the browser, so nothing of the talk is stored here.
/** The two actions that take a whole list of land, with the name the list has in the land. */
const LAND_LISTS = { landParts: "parts", landUses: "uses" };
const actionValue = z.union([z.string().max(80), z.number().finite()]);
/** A list, or what is wrong with it: houseRules counts it before reading it, and keeps only its own fields. */
function readLandList(field, list) {
  const most = LAND_LIMITS.areaSqm.max;
  const land = { areaSqm: most, reservedSqm: most, [field]: list };
  return landProblem(land) ? null : (normalizeFarmLand(land)[field] ?? []);
}
const spokenAction = z
  .object({ action: z.string().max(40), to: z.unknown().optional(), by: z.number().finite().optional() })
  .transform((said, context) => {
    const field = Object.prototype.hasOwnProperty.call(LAND_LISTS, said.action) ? LAND_LISTS[said.action] : null;
    if (said.to === undefined || (!field && actionValue.safeParse(said.to).success) || (field && said.to === null)) return said;
    const list = field && Array.isArray(said.to) ? readLandList(field, said.to) : null;
    if (list) return { ...said, to: list };
    context.addIssue({ code: "custom", message: "An action of the question has a value that cannot be" });
    return z.NEVER;
  });
const openQuestion = z.object({
  id: z.string().max(40),
  expects: z.string().max(40).optional(),
  way: z.union([z.literal(1), z.literal(-1)]).optional(),
  choices: z.array(z.object({ id: z.string().max(80), actions: z.array(spokenAction).max(12) })).max(10),
  // The farmer's words that the question is about, read again once it is answered (services/landTalk.js).
  words: z.string().max(500).optional(),
});
// What the farmer wants and what is ruled out so far (services/talk.js), kept by the browser.
const farmTalk = z.object({
  goal: z.enum(["words", "size", "longer", "bird", "fill", "none"]),
  wish: z.string().max(500).optional(),
  budgetInr: finite.min(0).optional(),
  land: farmBargainRequest.shape.land,
  without: z.array(z.string().max(40)).max(12),
  skipped: z.array(z.enum(["budget", "land"])).max(4),
  maxCostInr: finite.min(0).optional(),
  maxBirds: finite.min(0).optional(),
  shown: z.object({ birds: finite.min(0), costInr: finite.min(0) }).optional(),
});
const farmSayRequest = farmBargainRequest.extend({
  talk: farmTalk.nullable().optional(),
  loanTerms: z
    .object({ loanSharePct: finite, interestPct: finite, tenureYears: finite, moratoriumMonths: finite, frequency: z.string().max(20) })
    .partial()
    .optional(),
  question: openQuestion.nullable().optional(),
});
/** An order for the language model: the words are all it needs, because the browser checks the limits. */
const farmOrderRequest = z.object({ text: farmBargainRequest.shape.text });

const farmCompareRequest = z.object({
  config: farmConfig,
  assumptions: poultryAssumptions,
  change: z.object({
    birds: z.number().int().min(10).max(200000).optional(),
    birdType: designOption,
    housingSystem: designOption,
    farmingModel: designOption,
    feedingSystem: designOption,
    roofSheet: designOption,
  }),
});

// Item 19: one batch as the farmer logs it after building. Amounts are optional: a batch can be logged while it runs.
const amount = z.number().finite().min(0).max(1e12).optional();
const batchLogBody = z
  .object({
    placedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Placement date must be YYYY-MM-DD"),
    birdsPlaced: z.number().int().min(1).max(1000000),
    deaths: z.number().int().min(0).max(1000000).default(0),
    feedKg: amount,
    soldKg: amount,
    eggs: z.number().int().min(0).max(1e9).optional(),
    moneyInInr: amount,
    costsInr: amount,
    notes: z.string().trim().max(500).optional(),
  })
  .refine((batch) => batch.deaths <= batch.birdsPlaced, { message: "Deaths cannot be more than the birds placed", path: ["deaths"] })
  .refine((batch) => !Number.isNaN(Date.parse(batch.placedOn)), { message: "Placement date is not a real date", path: ["placedOn"] });

/* ------------------------------- farm manager ------------------------------- */

const realDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "A day must be YYYY-MM-DD")
  .refine((day) => !Number.isNaN(Date.parse(day)) && new Date(day).toISOString().startsWith(day), "Not a real day");
const personName = z.string().trim().min(1, "A name is required").max(60);
const newFlockBody = z.object({
  birdType: z.string().trim().min(1).max(40),
  houseId: z.string().refine(isHouseId, "Not a house").optional(),
  shedNo: z.number().int().min(1).max(100).default(1),
  placedOn: realDay,
  birdsPlaced: z.number().int().min(1).max(1000000),
});
const closeFlockBody = z.object({ closedOn: realDay });
const flockDayBody = z.object({
  deaths: z.number().int().min(0).max(1000000),
  feedKg: z.number().finite().min(0).max(1000000).nullish(),
  eggs: z.number().int().min(0).max(1000000).nullish(),
  note: z.string().trim().max(300).nullish(),
});
const lowAt = z.number().finite().min(0).max(1000000).nullable();
const newStockBody = z.object({
  kind: z.enum(["feed", "other"]),
  name: personName,
  unit: z.enum(["kg", "bags", "litres", "doses", "pieces"]),
  lowAt: lowAt.optional(),
  amount: z.number().finite().min(0).max(1000000).default(0),
}).refine((item) => item.kind !== "feed" || item.unit === "kg", { message: "Feed is kept in kg", path: ["unit"] });
const stockLowBody = z.object({ lowAt });
const stockMoveBody = z.object({ change: z.number().finite().min(-1000000).max(1000000).refine((change) => change !== 0, "The change cannot be zero") });
const newWorkerBody = z.object({ name: personName });
const joinBody = z.object({ code: z.string().trim().min(20).max(100) });

const poultryRiskRequest = z.object({
  config: farmConfig,
  assumptions: poultryAssumptions,
  risk: z
    .object({
      outbreakChancePct: finite.min(0).max(50).optional(),
      salePriceSigmaLog: finite.min(0).max(1).optional(),
      feedPriceBandPct: finite.min(0).max(50).optional(),
    })
    .default({}),
  options: z
    .object({
      years: z.number().int().min(1).max(15).default(5),
      discountRatePct: finite.min(0).max(30).default(10),
      trials: z.number().int().min(500).max(20_000).default(5000),
      seed: z.number().int().min(0).max(2 ** 31 - 1).default(1),
    })
    .prefault({}),
});

const PLAN_BIRD_TYPES = ["broiler", "layer-cage", "layer-floor", "desi"];

const farmPlanRequest = z
  .object({
    birdType: z.enum(PLAN_BIRD_TYPES, { error: "Choose eggs, meat or desi birds" }),
    state: z.string({ error: "Choose your state" }).trim().min(1, { error: "Choose your state" }).max(60),
    district: z.string().trim().max(80).default(""),
    birds: z.number({ error: "Birds must be a number" }).int().min(1).max(100000).optional(),
    budgetInr: finite.positive().max(1_000_000_000).optional(),
    loan: z.enum(["yes", "no", "unsure"]).optional(),
    incomeMonthlyInr: finite.positive().max(100_000_000).optional(),
    land: z
      .object({
        acres: finite.positive().max(10000).optional(),
        guntha: finite.positive().max(400000).optional(),
        areaSqm: finite.positive().max(40_000_000).optional(),
        lengthM: finite.positive().max(10000).optional(),
        widthM: finite.positive().max(10000).optional(),
        reservedSqm: keptGround,
      })
      .refine(...keptWithinLand)
      .optional(),
  })
  .refine((d) => d.budgetInr === undefined || d.loan !== undefined, { error: "Say whether you will take a bank loan", path: ["loan"] });

module.exports = {
  CONFIG_TYPES,
  POULTRY_ASSUMPTION_FIELDS,
  MAX_CHAT_TURNS,
  MAX_MESSAGE_CHARS,
  MAX_NAME_LENGTH,
  chatMessages,
  configurationDetailsBody,
  configurationId,
  firstIssue,
  locale,
  poultryAssumptions,
  sectionId,
  poultryCalculateRequest,
  poultryRiskRequest,
  farmPlanRequest,
  farmBargainRequest,
  farmConfig,
  farmSayRequest,
  farmOrderRequest,
  farmCompareRequest,
  farmConfig,
  batchLogBody,
  closeFlockBody,
  flockDayBody,
  joinBody,
  newFlockBody,
  newStockBody,
  newWorkerBody,
  realDay,
  stockLowBody,
  stockMoveBody,
  saveConfigurationBody,
  configurationDesignBody,
};
