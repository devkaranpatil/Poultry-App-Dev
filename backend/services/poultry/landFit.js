// Where a farm's sheds stand on the farmer's land, and the most birds a plot holds. The same arithmetic as
// src/lib/landFit.ts (a test keeps the two equal).
//
// Gaps: 10 m between sheds of one bird is the planner's default (DAHD 2015 asks for 30 ft); 30.48 m between
// different birds is DAHD 2015's 100 ft. Edge: 5 m is the planner's default; 10 m above 5,000 birds is CPCB's.
//
// Sheds stand in rows with their long side along z, and both ways round the plot are tried; two kinds of bird that do
// not fit so are tried in columns and in the other order too. A cleverer arrangement
// may exist, so a shed left out means "we could not place it", not that it cannot be done.

const LIMITS = require("../../../shared/poultry-limits.json");
const { spaceFor } = require("../flock");
const { SQFT_PER_SQM, sqftPerBird } = require("../../data/poultry/norms");

const SQM_PER_ACRE = 4046.86;
const SQM_PER_GUNTHA = 101.17;
const E = 1e-9;

const up1 = (x) => Math.ceil(x * 10 - E) / 10;
const down1 = (x) => Math.floor(x * 10 + E) / 10;
const positive = (n) => typeof n === "number" && Number.isFinite(n) && n > 0;

/** A size as a real number above 0, from a number or a numeric string; 0 when it is not one. */
function size(value) {
  const n = typeof value === "number" || typeof value === "string" ? Number(value) : 0;
  return positive(n) ? n : 0;
}

/** The land in any value that gives a usable size, however large; null otherwise (one side alone is no size). */
function readLand(value) {
  if (!value || typeof value !== "object") return null;
  const { lengthM, widthM, areaSqm, acres, guntha, reservedSqm } = value;
  let land;
  if (positive(lengthM) && positive(widthM)) land = { areaSqm: lengthM * widthM, lengthM, widthM };
  else {
    const area = positive(areaSqm) ? areaSqm : positive(acres) ? acres * SQM_PER_ACRE : positive(guntha) ? guntha * SQM_PER_GUNTHA : null;
    if (area === null) return null;
    if (positive(lengthM)) land = { areaSqm: area, lengthM, widthM: area / lengthM };
    else if (positive(widthM)) land = { areaSqm: area, lengthM: area / widthM, widthM };
    else land = { areaSqm: area };
  }
  if (positive(reservedSqm)) land.reservedSqm = reservedSqm;
  return land;
}

/** The ways round the plot: lengthM runs along z. The reserved ground comes off the end of the long side. */
function plotsOf(land) {
  const sided = positive(land.lengthM) && positive(land.widthM);
  const side = Math.sqrt(land.areaSqm);
  const long = sided ? Math.max(land.lengthM, land.widthM) : side;
  const short = sided ? Math.min(land.lengthM, land.widthM) : side;
  const depthM = positive(land.reservedSqm) ? Math.min(long, land.reservedSqm / short) : 0;
  const plot = (lengthM, widthM, cut) => ({ lengthM, widthM, assumedSquare: !sided, reserved: depthM > 0 ? { side: cut, depthM } : null });
  return long - short > E ? [plot(long, short, "z"), plot(short, long, "x")] : [plot(long, short, "z")];
}

/** The ground sheds may stand on, inside the edge and clear of the reserved strip. */
function roomOf({ lengthM, widthM, reserved }, edgeM) {
  const cut = (side) => (reserved?.side === side ? reserved.depthM : 0);
  return { x: widthM - cut("x") - 2 * edgeM, z: lengthM - cut("z") - 2 * edgeM };
}

const edgeFor = (birds) => (birds > LIMITS.edgeGapAboveBirds ? LIMITS.edgeGapLarge : LIMITS.edgeGapSmall);
const gapBetween = (a, b) => (a.birdType === b.birdType ? LIMITS.plannerShedGap : LIMITS.birdsGap);

/**
 * False where the sheds cannot stand on the plot whatever way they are placed: two sheds are at least a gap apart, so
 * each takes half a gap round itself, and those pieces together must lie on the room with half a gap round it. Far
 * cheaper than placing them; a true says nothing.
 */
function mayHold(land, houses) {
  const sheds = shedsOf(houses);
  const edgeM = edgeFor(houses.slice(0, LIMITS.houses.max).reduce((sum, house) => sum + size(house.birds), 0));
  const gap = Math.min(LIMITS.plannerShedGap, LIMITS.birdsGap);
  const needed = sheds.reduce((sum, shed) => sum + (shed.length + gap) * (shed.width + gap), 0);
  return plotsOf(readLand(land) ?? { areaSqm: 0 }).some((plot) => {
    const room = roomOf(plot, edgeM);
    return needed <= (room.x + gap) * (room.z + gap) + 0.001;
  });
}

/** Every shed of the houses, one bird after another, the longest first: the order does not depend on the input's. */
function shedsOf(houses) {
  const sheds = [];
  for (const house of houses.slice(0, LIMITS.houses.max)) {
    const count = Math.min(LIMITS.shedCount.max, Math.floor(size(house.shedCount)));
    const length = size(house.length);
    const width = size(house.width);
    // A house with no usable number of sheds still counts: as one shed that cannot be placed.
    for (let index = 0; index < Math.max(1, count); index++) {
      sheds.push({ houseId: house.id, birdType: house.birdType, index, length: count > 0 ? length : 0, width: count > 0 ? width : 0 });
    }
  }
  return sheds.sort(
    (a, b) => (a.birdType < b.birdType ? -1 : a.birdType > b.birdType ? 1 : 0) || b.length - a.length || b.width - a.width || (a.houseId < b.houseId ? -1 : a.houseId > b.houseId ? 1 : 0) || a.index - b.index,
  );
}

/** Rows of sheds from the low corner of the room. `apart`: each kind of bird starts its own row. */
function pack(sheds, room, apart) {
  const placed = [];
  const left = [];
  let row = []; // the sheds of the present row
  let rowZ = 0;
  // Sheds that can still push one down: rows only go further, so those far behind are left out of the search.
  let near = [];
  const behind = Math.max(LIMITS.plannerShedGap, LIMITS.birdsGap);
  for (const shed of sheds) {
    const { length, width } = shed;
    // As far down as the sheds already standing beside this place allow.
    const at = (x, from) => {
      let z = from;
      for (const other of near) {
        const gap = gapBetween(other.shed, shed);
        if (Math.max(other.x - (x + width), x - (other.x + other.shed.width)) < gap - E) z = Math.max(z, other.z + other.shed.length + gap);
      }
      return { shed, x, z };
    };
    const holds = (spot) => length > 0 && width > 0 && spot.x + width <= room.x + E && spot.z + length <= room.z + E;
    const last = row[row.length - 1];
    let spot = null;
    if (!last || !apart || last.shed.birdType === shed.birdType) {
      const next = at(last ? last.x + last.shed.width + gapBetween(last.shed, shed) : 0, rowZ);
      if (holds(next)) spot = next;
    }
    if (!spot && last) {
      const under = Math.max(...row.map((other) => other.z + other.shed.length)) + LIMITS.plannerShedGap;
      const next = at(0, under);
      if (holds(next)) {
        spot = next;
        row = [];
        rowZ = under;
        near = near.filter((other) => other.z + other.shed.length + behind > rowZ);
      }
    }
    if (!spot) {
      left.push(shed);
      continue;
    }
    row.push(spot);
    placed.push(spot);
    near.push(spot);
  }
  return { placed, left, area: placed.reduce((sum, { shed }) => sum + shed.length * shed.width, 0) };
}

/** The same rows lying across the room, so they run as columns; every shed still has its long side along z. */
function packColumns(sheds, room, apart) {
  const turn = (shed) => ({ ...shed, length: shed.width, width: shed.length });
  const found = pack(sheds.map(turn), { x: room.z, z: room.x }, apart);
  return { ...found, placed: found.placed.map(({ shed, x, z }) => ({ shed: turn(shed), x: z, z: x })), left: found.left.map(turn) };
}

/**
 * Places the sheds of every house on the land. Rows are tried first. When two or more kinds of bird do not all stand
 * that way, rows and columns are tried with the kinds in this order and the other way round: 20 passes at the most,
 * and another arrangement is taken only when it places more sheds.
 */
function fitOnLand(land, houses) {
  const sheds = shedsOf(houses);
  const edgeM = edgeFor(houses.slice(0, LIMITS.houses.max).reduce((sum, house) => sum + size(house.birds), 0));
  const mixed = sheds.some((shed) => shed.birdType !== sheds[0].birdType);
  let best = null;
  const plots = plotsOf(readLand(land) ?? { areaSqm: 0 });
  for (const plot of plots) {
    for (const apart of mixed ? [false, true] : [false]) {
      const found = pack(sheds, roomOf(plot, edgeM), apart);
      if (!best || found.placed.length > best.placed.length || (found.placed.length === best.placed.length && found.area > best.area + E)) best = { ...found, plot };
    }
  }
  const left = () => best.left.length;
  if (mixed && left() > 0) {
    const otherWayRound = [...sheds].sort((a, b) => (a.birdType > b.birdType ? -1 : a.birdType < b.birdType ? 1 : 0));
    for (const place of [pack, packColumns]) {
      for (const order of [sheds, otherWayRound]) {
        for (const plot of plots) {
          for (const apart of [false, true]) {
            if (left() === 0) break;
            const found = place(order, roomOf(plot, edgeM), apart);
            if (found.placed.length > best.placed.length) best = { ...found, plot };
          }
        }
      }
    }
  }
  const { reserved, ...plot } = best.plot;
  const gap = LIMITS.plannerShedGap;
  return {
    fits: best.left.length === 0,
    plot,
    reserved,
    edgeM,
    placed: best.placed.map(({ shed, x, z }) => ({
      houseId: shed.houseId,
      index: shed.index,
      x: edgeM + x + shed.width / 2 - plot.widthM / 2,
      z: edgeM + z + shed.length / 2 - plot.lengthM / 2,
      lengthM: shed.length,
      widthM: shed.width,
    })),
    unplaced: best.left.length,
    shedSqm: best.area,
    shortSqm: best.left.reduce((sum, shed) => sum + (shed.length + gap) * (shed.width + gap), 0),
  };
}

/** The widths worth trying: the widest the shed allows, a preferred one, and those that fill the plot across. */
function widthsFor(across, cap, prefer) {
  const { min } = LIMITS.width;
  const gap = LIMITS.plannerShedGap;
  const widths = new Set([cap]);
  if (prefer >= min && prefer <= cap) widths.add(prefer);
  for (let abreast = 1; abreast <= LIMITS.shedCount.max; abreast++) {
    const width = down1(Math.min(cap, (across - (abreast - 1) * gap) / abreast));
    if (width < min) break;
    widths.add(width);
  }
  return [...widths];
}

/** Every way of standing sheds of one size in a grid on the land: the edge, the width, the rows and the most length. */
function* grids({ land, housingSystem, maxShedLengthM = LIMITS.plannerMaxShedLength, preferWidth }) {
  const cap = housingSystem === "environment-controlled" ? LIMITS.width.max : LIMITS.openShedRecommendedWidth;
  const longest = Math.min(LIMITS.length.max, maxShedLengthM);
  const gap = LIMITS.plannerShedGap;
  const most = LIMITS.shedCount.max;
  for (const plot of plotsOf(land)) {
    for (const edgeM of [LIMITS.edgeGapSmall, LIMITS.edgeGapLarge]) {
      const room = roomOf(plot, edgeM);
      for (const width of widthsFor(room.x, cap, preferWidth)) {
        const abreast = Math.floor((room.x + gap) / (width + gap) + E);
        for (let rows = 1; rows <= most && abreast > 0; rows++) {
          const length = down1(Math.min(longest, (room.z - (rows - 1) * gap) / rows));
          if (!(length >= LIMITS.length.min)) break;
          yield { edgeM, width, cap, length, room: abreast * rows };
        }
      }
    }
  }
}

const holdsBirds = (length, width, space) => Math.floor((length * width * SQFT_PER_SQM) / space + 1e-9);
/** The first candidate that comes earlier in `keys` (smaller is better). */
function better(a, b) {
  if (!b) return true;
  const at = a.keys.findIndex((key, i) => Math.abs(key - b.keys[i]) > E);
  return at >= 0 && a.keys[at] < b.keys[at];
}

/** The smallest sheds that hold `birds` and can be placed, fewest sheds first; null when none were found. */
function shapeFor({ land, birds, space, housingSystem, maxShedLengthM, preferWidth }) {
  const read = readLand(land);
  if (!read) return null;
  let best = null;
  for (const { edgeM, width, length: longest, room } of grids({ land: read, housingSystem, maxShedLengthM, preferWidth })) {
    const sheds = Math.min(LIMITS.shedCount.max, room);
    const perShed = holdsBirds(longest, width, space);
    if (sheds * perShed < birds) continue;
    for (let shedCount = Math.ceil(birds / perShed); shedCount <= sheds; shedCount++) {
      const share = Math.ceil(birds / shedCount);
      let length = up1(Math.max(LIMITS.length.min, (share * space) / (width * SQFT_PER_SQM)));
      while (holdsBirds(length, width, space) < share) length = up1(length + 0.1);
      if (length > longest + E || edgeFor(shedCount * holdsBirds(length, width, space)) > edgeM) continue;
      const found = { shedCount, length, width, keys: [shedCount, Math.abs(width - preferWidth), length] };
      if (better(found, best)) best = found;
      break;
    }
  }
  return best && { shedCount: best.shedCount, length: best.length, width: best.width };
}

/**
 * The most birds of one kind that the plot holds, searched over shed counts and lengths: the edge changes at 5,000
 * birds, so fit does not rise and fall smoothly with the flock. Never tighter than the official space a bird.
 */
function mostBirds(land, { birdType, housingSystem, stockingDensity = null, maxShedLengthM }) {
  const read = readLand(land);
  const norm = sqftPerBird(birdType, housingSystem);
  if (!read || norm === null) return null;
  const space = Math.max(norm, spaceFor(birdType, housingSystem, stockingDensity));
  let best = null;
  for (const { edgeM, width, cap, length: longest, room } of grids({ land: read, housingSystem, maxShedLengthM })) {
    const limit = edgeM === LIMITS.edgeGapSmall ? Math.min(LIMITS.edgeGapAboveBirds, LIMITS.plannerMaxBirds) : LIMITS.plannerMaxBirds;
    const sheds = Math.min(LIMITS.shedCount.max, room);
    const perShed = holdsBirds(longest, width, space);
    const full = sheds * perShed;
    if (full <= 0) continue;
    const over = full > limit;
    const stoppedBy = over && limit === LIMITS.plannerMaxBirds ? "planner-ceiling" : !over && room > sheds ? "shed-limit" : "land";
    // Over the limit, the sheds are made shorter so that all together stay at it or just under.
    for (let shedCount = over ? Math.ceil(limit / perShed) : sheds; shedCount <= sheds; shedCount++) {
      let length = longest;
      if (over) {
        const share = Math.floor(limit / shedCount);
        length = down1(Math.min(longest, ((share + 1) * space) / (width * SQFT_PER_SQM) - 1e-6));
        while (holdsBirds(length, width, space) > share) length = down1(length - 0.1);
      }
      const birds = shedCount * holdsBirds(length, width, space);
      if (length < LIMITS.length.min || birds <= 0) continue;
      const found = { birds, shedCount, length, width, stoppedBy, keys: [-(over ? limit : birds), shedCount, cap - width, length] };
      if (better(found, best)) best = found;
    }
  }
  if (!best) return null;
  const { keys: _, ...most } = best;
  return most;
}

module.exports = { size, readLand, fitOnLand, mayHold, mostBirds, shapeFor, SQM_PER_ACRE, SQM_PER_GUNTHA };
