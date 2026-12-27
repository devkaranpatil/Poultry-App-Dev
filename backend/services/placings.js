// How much placing of sheds one request may do. Placing hundreds of small sheds takes milliseconds, and a search tries
// many shapes, so searches stop after a fixed count of sheds tried: a count, not a clock, so that the same request
// always gets the same answer. Requests are answered one at a time, so one counter does.

const { fitOnLand, size } = require("./poultry/landFit");

/** Sheds tried by all the searches of one request, and by any one search. */
const PER_REQUEST = 40_000;
const PER_SEARCH = 12_000;

let spent = 0;
let depth = 0;

/** `answer` with a count of its own; one inside another shares the outer one's. */
const withPlacings = (answer) => (...args) => {
  if (depth === 0) spent = 0;
  depth += 1;
  try {
    return answer(...args);
  } finally {
    depth -= 1;
  }
};

/** A new search: true from its function for as long as it may still try another shape. */
function search() {
  const from = spent;
  return () => spent - from < PER_SEARCH && spent < PER_REQUEST;
}

/** Whether every shed of these houses can be placed. */
function fitsOn(land, houses) {
  // Sheds larger together than the ground cannot be placed: known without trying.
  const ground = land.areaSqm - (land.reservedSqm ?? 0);
  const floor = houses.reduce((sum, house) => sum + size(house.length) * size(house.width) * size(house.shedCount), 0);
  if (floor > ground) return false;
  spent += houses.reduce((sum, house) => sum + size(house.shedCount), 10);
  return fitOnLand(land, houses).fits;
}

module.exports = { fitsOn, search, withPlacings };
