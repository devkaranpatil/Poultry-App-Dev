// Orders the fixed rules (services/orders.js) cannot read are read by the language model, into the same actions. As
// with what-if questions, its reading is checked against the farmer's own words: a number or a choice they do not
// contain is not carried out, and one wrong part drops the whole order.

const ACTIONS = require("../../shared/farm-actions.json");
const { CHOICES } = require("./orderWords");
const { directionOf, isNoOrder, namedIn, withUnits } = require("./orders");
const { tidy } = require("./spokenNumbers");

const SPEC = new Map(ACTIONS.map((action) => [action.id, action]));
// Places are matched by name, never by a model; so are the sheds of another bird.
const IDS = ACTIONS.filter((action) => action.group !== "groups" && action.id !== "state" && action.id !== "district").map((action) => action.id);
const NONE = "none";
const MAX_CHANGES = 6;
const M_PER_FT = 0.3048;

const ORDER_SCHEMA = {
  type: "object",
  properties: {
    isOrder: { type: "boolean" },
    changes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          action: { type: "string", enum: IDS },
          way: { type: "string", enum: ["set", "more", "less"] },
          number: { type: ["number", "null"] },
          unit: { type: "string", enum: [NONE, "m", "ft"] },
          choice: { type: "string", enum: [NONE, ...new Set(Object.values(CHOICES).flatMap((values) => Object.keys(values)))] },
        },
        required: ["action", "way", "number", "unit", "choice"],
      },
    },
  },
  required: ["isOrder", "changes"],
};

const ORDER_SYSTEM = [
  "You turn a farmer's order about their poultry farm plan into a list of changes. The words may be English, Hindi, Marathi or a mix.",
  "Set isOrder to true when the farmer tells you to change the farm, or says what is right for their own farm (\"1500 birds is right for us\" sets the birds). A question, a story, someone else's farm or a greeting is not an order: isOrder false and no changes.",
  'Give one entry for each change. way is "set" for a value to reach, "more" or "less" for an amount to add or take away.',
  `number is the number the farmer said, never one of your own; null when none was said. unit is "m" or "ft" for sizes, else "none". choice is the option named, else "none".`,
].join(" ");

/** The model's reading of `text` as actions, or null when any part of it is not in the farmer's words. */
function groundOrder(reading, text) {
  const changes = reading?.changes;
  if (reading?.isOrder !== true || !Array.isArray(changes) || changes.length === 0 || changes.length > MAX_CHANGES) return null;
  const whole = tidy(text);
  // The model is not believed about a refusal, a question or something that happened.
  if (isNoOrder(whole)) return null;
  const direction = directionOf(whole);
  const said = withUnits(whole).filter((number) => !number.half);
  const used = new Set();
  const actions = [];
  for (const change of changes) {
    const spec = SPEC.get(change?.action);
    if (!spec || !IDS.includes(spec.id)) return null;
    if (spec.kind === "choice") {
      const named = CHOICES[spec.id] ? namedIn(whole, CHOICES[spec.id]) : [];
      if (named.length !== 1 || named[0] !== change.choice) return null;
      actions.push({ action: spec.id, to: spec.id === "cageTiers" ? Number(change.choice) : change.choice });
      if (spec.id === "cageTiers") used.add(Number(change.choice));
      continue;
    }
    const number = said.find((each) => each.value === change.number);
    if (!number) return null;
    used.add(number.value);
    const isSize = spec.unit === "m";
    // "3 metres" is never 3 sheds and "42 rupees" never 42 birds. A size without a unit is asked about, not guessed.
    if (isSize ? change.unit !== number.unit || (number.unit !== "m" && number.unit !== "ft") : number.unit !== null && number.unit !== spec.unit) return null;
    if ((change.way === "less" && direction > 0) || (change.way === "more" && direction < 0)) return null;
    const value = isSize && change.unit === "ft" ? Math.round(change.number * M_PER_FT * 100) / 100 : change.number;
    actions.push(change.way === "set" ? { action: spec.id, to: value } : { action: spec.id, by: change.way === "less" ? -value : value });
  }
  // A number the model passed over means part of the order would be lost.
  return said.every((number) => used.has(number.value)) ? actions : null;
}

module.exports = { ORDER_SCHEMA, ORDER_SYSTEM, groundOrder };
