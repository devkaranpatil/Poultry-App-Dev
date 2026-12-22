/**
 * The flock's movement, kept free of three.js so it can be unit tested. Each bird is a small agent on the litter:
 * it stands and pecks, scratches the litter, wanders, walks to a feeder or drinker to eat, stretches and flaps its
 * wings, or sits to rest, on its own timer.
 *
 * Steering looks ahead: a walking bird turns away from birds and fittings in its path and slows behind a bird in
 * front, so the flock flows round itself instead of bumping and being shoved apart. Wandering birds drift a little
 * with their neighbours. Turns are rate-limited and speed changes gradual, so no bird snaps round or starts at full
 * speed. What contact remains is resolved by pushing birds apart, out of the fittings and inside the walls. A camera
 * brought down among them makes the nearest birds run, and a running bird startles its neighbours in turn.
 *
 * The pose the shader draws (stride, walking, pecking, sitting, scratching, flapping) is worked out from how far each
 * bird actually moved, contacts included, so even a bird nudged aside steps rather than slides.
 *
 * What a bird picks next is weighed by the flock's mood (flockMood.ts): the hour and the weather decide how much it
 * feeds, drinks, rests, keeps off wet litter or huddles.
 *
 * Caged birds do not move; they only switch between eating at the trough and looking about, and now and then
 * shuffle their wings.
 *
 * Everything lives in flat typed arrays so a flock of 1,200 costs a millisecond or two per frame.
 */

import { CALM, type FlockMood } from './flockMood';

export const Mode = {
  Idle: 0,
  Wander: 1,
  Seek: 2,
  Eat: 3,
  Rest: 4,
  Flee: 5,
  Scratch: 6,
  Flap: 7,
  /** Walking to dry litter or to warm neighbours, then sitting down. */
  Gather: 8,
} as const;
export type Mode = (typeof Mode)[keyof typeof Mode];

/** A round fitting the birds walk round: a feeder, drinker or pan. */
export interface Obstacle {
  x: number;
  z: number;
  r: number;
}

export interface FlockWorld {
  /** The litter the birds may stand on (their centres stay inside it). */
  bounds: { x0: number; x1: number; z0: number; z1: number };
  obstacles: Obstacle[];
  /** Places to eat, and to drink: fittings to stand round, or points under a nipple line (r 0). */
  feed: Obstacle[];
  water: Obstacle[];
  /** false for caged birds: they stay where they are. */
  mobile: boolean;
}

export interface BirdStart {
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

/** A spot the birds move away from, such as the camera held low over the litter. */
export interface Threat {
  x: number;
  z: number;
  r: number;
}

/** Walking pace of a broiler, metres a second, and how quickly it can change. */
export const WALK_SPEED = 0.24;
export const RUN_SPEED = 0.8;
const ACCEL = 1.4;
const BRAKE = 2.4;
/** Fastest turn, radians a second (quicker when fleeing). */
const TURN_RATE = 2.6;
/** Body radius at scale 1: birds closer than two of these push apart. */
export const BODY_RADIUS = 0.11;
/** A bird that wanders more than this far from where it was placed heads back, so the flock stays spread out. */
export const LEASH = 1.4;
/** How far a bird looks for food from its place. */
const FOOD_REACH = 3.5;
/** One stride per this many metres at scale 1. */
const STRIDE = 0.11;
/** How far ahead a walking bird looks for birds and fittings in its way, in body radii. */
const LOOK_AHEAD = 4;
/** A running bird this close (metres) startles a neighbour, about this often a second. */
const STARTLE_RANGE = 0.45;
const STARTLE_RATE = 3;
const CELL = 0.5;
/** Metres between the spots cold birds gather at. */
const HUDDLE_GAP = 2.4;

export interface FlockState {
  readonly count: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly heading: Float32Array;
  readonly speed: Float32Array;
  readonly scale: Float32Array;
  readonly homeX: Float32Array;
  readonly homeZ: Float32Array;
  readonly goalX: Float32Array;
  readonly goalZ: Float32Array;
  /** Where the bird faces once at its goal (the food it eats from), or away from a threat. */
  readonly goalFace: Float32Array;
  readonly hasFace: Uint8Array;
  readonly mode: Uint8Array;
  readonly timer: Float32Array;
  readonly wanderTurn: Float32Array;
  /** Per-bird random number in [0, 1), for the shader's timing. */
  readonly seed: Float32Array;
  /** Stride phase in radians: advances with distance actually moved, so the feet do not slide. */
  readonly gait: Float32Array;
  /** 0 standing, 1 walking at full pace (smoothed, from the distance actually moved). */
  readonly walk: Float32Array;
  /** 0 to 1: how much of the time the head is down pecking (smoothed). */
  readonly feed: Float32Array;
  /** 0 standing, 1 sitting on the litter (smoothed). */
  readonly sit: Float32Array;
  /** 0 to 1: raking the litter with the feet (smoothed). */
  readonly scratch: Float32Array;
  /** 0 to 1: wings out and beating (smoothed). */
  readonly flap: Float32Array;
  /** 1 when this run started with a burst of wingbeats (about a third of frights do). */
  readonly flapRun: Uint8Array;
  /** Seconds left before a running neighbour can set this bird off again, so a fright dies out. */
  readonly calm: Float32Array;
  /** The share of rest the flock last settled into; a real change of mood wakes or settles every bird within moments. */
  settled: number;
  readonly random: () => number;
}

/** A small seeded random generator (mulberry32), so runs repeat exactly in tests. */
function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), t | 1);
    r ^= r + Math.imul(r ^ (r >>> 7), r | 61);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
/** The signed angle from a to b, in (-PI, PI]. */
export function angleTo(a: number, b: number): number {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d <= -Math.PI) d += TAU;
  return d;
}

/** The heading (0 facing +z) that points from (x, z) towards (tx, tz). */
const headingTo = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);

const approach = (value: number, target: number, rate: number, dt: number) => value + (target - value) * (1 - Math.exp(-rate * dt));

export function createFlock(birds: readonly BirdStart[], seed = 1): FlockState {
  const n = birds.length;
  const f = () => new Float32Array(n);
  const state: FlockState = {
    count: n,
    x: f(),
    z: f(),
    heading: f(),
    speed: f(),
    scale: f(),
    homeX: f(),
    homeZ: f(),
    goalX: f(),
    goalZ: f(),
    goalFace: f(),
    hasFace: new Uint8Array(n),
    mode: new Uint8Array(n),
    timer: f(),
    wanderTurn: f(),
    seed: f(),
    gait: f(),
    walk: f(),
    feed: f(),
    sit: f(),
    scratch: f(),
    flap: f(),
    flapRun: new Uint8Array(n),
    calm: f(),
    settled: -1,
    random: seeded(seed),
  };
  const random = state.random;
  birds.forEach((bird, i) => {
    state.x[i] = state.homeX[i] = bird.x;
    state.z[i] = state.homeZ[i] = bird.z;
    state.heading[i] = bird.yaw;
    state.scale[i] = bird.scale;
    state.seed[i] = random();
    state.gait[i] = random() * TAU;
    // Start part-way through a spell of pecking or looking about, so the flock does not move in step.
    state.mode[i] = random() < 0.5 ? Mode.Eat : Mode.Idle;
    state.timer[i] = random() * 6;
    state.feed[i] = state.mode[i] === Mode.Eat ? 1 : 0;
  });
  return state;
}

/** Picks what a bird does next, and for how long. */
const inside = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

function nextActivity(state: FlockState, world: FlockWorld, i: number, mood: FlockMood) {
  const random = state.random;
  state.hasFace[i] = 0;
  if (!world.mobile) {
    // Caged: eat at the trough, then look about; now and then a shuffle of the wings.
    const was = state.mode[i];
    if (random() < mood.asleep) {
      state.mode[i] = Mode.Rest;
      state.timer[i] = 15 + random() * 30;
      return;
    }
    if (was !== Mode.Flap && random() < 0.06) {
      state.mode[i] = Mode.Flap;
      state.timer[i] = 0.5 + random() * 0.4;
      return;
    }
    const eating = was !== Mode.Eat;
    state.mode[i] = eating ? Mode.Eat : Mode.Idle;
    state.timer[i] = eating ? 4 + random() * 8 : 3 + random() * 6;
    return;
  }
  // A bird on litter the rain has reached walks in to dry ground first; one that is cold joins its neighbours.
  const wet = mood.wetEdge > 0.05 && Math.min(state.x[i] - world.bounds.x0, world.bounds.x1 - state.x[i]) < mood.wetEdge;
  if (wet) {
    state.goalX[i] = state.x[i] < (world.bounds.x0 + world.bounds.x1) / 2 ? world.bounds.x0 + mood.wetEdge + 0.2 + random() * 0.6 : world.bounds.x1 - mood.wetEdge - 0.2 - random() * 0.6;
    state.goalZ[i] = state.z[i] + (random() - 0.5) * 0.8;
    state.mode[i] = Mode.Gather;
    state.timer[i] = 8;
    return;
  }
  const total = mood.idle + mood.scratch + mood.flap + mood.wander + mood.feed + mood.drink + mood.rest;
  let roll = random() * total;
  const falls = (share: number) => {
    roll -= share;
    return roll < 0;
  };
  if (falls(mood.idle)) {
    state.mode[i] = Mode.Idle; // stand and peck at the litter, or look about
    state.timer[i] = 2 + random() * 5;
  } else if (falls(mood.scratch)) {
    state.mode[i] = Mode.Scratch; // rake the litter, then peck at what turned up
    state.timer[i] = 1.5 + random() * 3;
  } else if (falls(mood.flap)) {
    state.mode[i] = Mode.Flap; // stretch and beat the wings
    state.timer[i] = 0.6 + random() * 0.6;
  } else if (falls(mood.wander)) {
    state.mode[i] = Mode.Wander;
    state.timer[i] = 2 + random() * 4;
    state.wanderTurn[i] = (random() - 0.5) * 1.2;
  } else if (falls(mood.feed + mood.drink) && pickFood(state, world, i, random() * (mood.feed + mood.drink) < mood.drink ? world.water : world.feed, mood.wetEdge)) {
    state.mode[i] = Mode.Seek;
    state.timer[i] = 18; // give up if it cannot get there
  } else if (random() < mood.huddle * 0.9 && state.mode[i] !== Mode.Gather) {
    // Birds share the same few gathering spots, and the push apart packs them round each one.
    state.goalX[i] = inside((Math.round(state.homeX[i] / HUDDLE_GAP) + (random() - 0.5) * 0.25) * HUDDLE_GAP, world.bounds.x0 + mood.wetEdge, world.bounds.x1 - mood.wetEdge);
    state.goalZ[i] = inside((Math.round(state.homeZ[i] / HUDDLE_GAP) + (random() - 0.5) * 0.25) * HUDDLE_GAP, world.bounds.z0, world.bounds.z1);
    state.mode[i] = Mode.Gather;
    state.timer[i] = 10;
  } else {
    state.mode[i] = Mode.Rest;
    state.timer[i] = (6 + random() * 14) * (1 + mood.asleep * 2);
  }
}

/** Chooses one of the nearer food places and a spot at its rim to stand; false when none is in reach. */
function pickFood(state: FlockState, world: FlockWorld, i: number, places: Obstacle[], wetEdge: number): boolean {
  if (places.length === 0) return false;
  const hx = state.homeX[i];
  const hz = state.homeZ[i];
  let best: Obstacle | null = null;
  let bestScore = Infinity;
  for (const food of places) {
    if (wetEdge > 0.05 && Math.min(food.x - world.bounds.x0, world.bounds.x1 - food.x) < wetEdge) continue;
    const d = Math.hypot(food.x - hx, food.z - hz);
    if (d > FOOD_REACH) continue;
    const score = d * (0.6 + state.random() * 0.8);
    if (score < bestScore) {
      bestScore = score;
      best = food;
    }
  }
  if (!best) return false;
  // A spot round the rim on the side the bird comes from, give or take, so birds ring a feeder.
  const from = headingTo(best.x, best.z, state.x[i], state.z[i]);
  const angle = from + (state.random() - 0.5) * 2.2;
  const stand = best.r + BODY_RADIUS * state.scale[i] + 0.03;
  state.goalX[i] = best.x + Math.sin(angle) * stand;
  state.goalZ[i] = best.z + Math.cos(angle) * stand;
  state.goalFace[i] = headingTo(state.goalX[i], state.goalZ[i], best.x, best.z);
  return true;
}

/** Reusable spatial hash for the neighbour search, and the positions at the start of the step. */
interface Grid {
  head: Int32Array;
  next: Int32Array;
  columns: number;
  rows: number;
  prevX: Float32Array;
  prevZ: Float32Array;
}
const grids = new WeakMap<FlockState, Grid>();

function gridFor(state: FlockState, world: FlockWorld): Grid {
  const columns = Math.max(1, Math.ceil((world.bounds.x1 - world.bounds.x0) / CELL) + 1);
  const rows = Math.max(1, Math.ceil((world.bounds.z1 - world.bounds.z0) / CELL) + 1);
  let grid = grids.get(state);
  if (!grid || grid.columns !== columns || grid.rows !== rows) {
    grid = {
      head: new Int32Array(columns * rows),
      next: new Int32Array(state.count),
      columns,
      rows,
      prevX: new Float32Array(state.count),
      prevZ: new Float32Array(state.count),
    };
    grids.set(state, grid);
  }
  return grid;
}

const column = (grid: Grid, world: FlockWorld, x: number) => Math.min(grid.columns - 1, Math.max(0, Math.floor((x - world.bounds.x0) / CELL)));
const row = (grid: Grid, world: FlockWorld, z: number) => Math.min(grid.rows - 1, Math.max(0, Math.floor((z - world.bounds.z0) / CELL)));

function fillGrid(state: FlockState, world: FlockWorld, grid: Grid) {
  grid.head.fill(-1);
  for (let i = 0; i < state.count; i += 1) {
    const cell = row(grid, world, state.z[i]) * grid.columns + column(grid, world, state.x[i]);
    grid.next[i] = grid.head[cell];
    grid.head[cell] = i;
  }
}

/** Calls visit(j) for every other bird in the cells around bird i (a 3 x 3 block, 1.5 m across). */
function forNeighbours(state: FlockState, world: FlockWorld, grid: Grid, i: number, visit: (j: number) => void) {
  const c = column(grid, world, state.x[i]);
  const r = row(grid, world, state.z[i]);
  for (let rr = Math.max(0, r - 1); rr <= Math.min(grid.rows - 1, r + 1); rr += 1) {
    for (let cc = Math.max(0, c - 1); cc <= Math.min(grid.columns - 1, c + 1); cc += 1) {
      for (let j = grid.head[rr * grid.columns + cc]; j !== -1; j = grid.next[j]) if (j !== i) visit(j);
    }
  }
}

/**
 * Looks ahead along the bird's heading: returns a change of heading (radians) away from the birds and fittings in
 * its path, and how much to slow for a bird close in front (1 no change, 0.2 nearly stopped).
 */
function avoidance(state: FlockState, world: FlockWorld, grid: Grid, i: number, heading: number): { turn: number; slow: number } {
  const { x, z, scale } = state;
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const reach = BODY_RADIUS * scale[i] * LOOK_AHEAD;
  let turn = 0;
  let slow = 1;
  const consider = (ox: number, oz: number, radius: number, isBird: boolean) => {
    const dx = ox - x[i];
    const dz = oz - z[i];
    const ahead = dx * fx + dz * fz;
    if (ahead <= 0 || ahead > reach + radius) return;
    // Offset across the path, positive on the side a positive change of heading turns towards.
    const side = dx * fz - dz * fx;
    const clearance = radius + BODY_RADIUS * scale[i];
    if (Math.abs(side) >= clearance) return;
    const urgency = (1 - ahead / (reach + radius)) * (1 - Math.abs(side) / clearance);
    // Turn to the other side; dead ahead, each bird picks by its seed, so a pair splits both ways.
    const away = Math.abs(side) < 1e-3 ? (state.seed[i] > 0.5 ? 1 : -1) : -Math.sign(side);
    turn += away * urgency * 1.4;
    if (isBird) slow = Math.min(slow, (ahead / (reach + radius)) * 0.8 + 0.2);
  };
  forNeighbours(state, world, grid, i, (j) => consider(x[j], z[j], BODY_RADIUS * scale[j], true));
  for (const o of world.obstacles) {
    if (Math.abs(o.x - x[i]) > reach + o.r + 0.3 || Math.abs(o.z - z[i]) > reach + o.r + 0.3) continue;
    consider(o.x, o.z, o.r, false);
  }
  return { turn: Math.max(-1.2, Math.min(1.2, turn)), slow };
}

/** Sets a bird running away along a heading (a bird already running keeps its run). */
function startle(state: FlockState, i: number, away: number) {
  if (state.mode[i] === Mode.Flee) return;
  state.flapRun[i] = state.random() < 0.35 ? 1 : 0;
  state.mode[i] = Mode.Flee;
  state.timer[i] = 0.6 + state.random() * 0.6;
  state.calm[i] = 5;
  state.goalFace[i] = away;
  state.hasFace[i] = 1;
}

/** Thunder: most of the flock starts at once, each bird its own way; caged birds beat their wings. */
export function startleFlock(state: FlockState, world: FlockWorld, share: number): void {
  for (let i = 0; i < state.count; i += 1) {
    if (state.random() >= share) continue;
    if (world.mobile) startle(state, i, state.heading[i] + (state.random() - 0.5) * 2);
    else {
      state.mode[i] = Mode.Flap;
      state.timer[i] = 0.4 + state.random() * 0.5;
    }
  }
}

/** Advances the flock by dt seconds (clamp dt before calling: a stalled tab should not teleport birds). */
export function stepFlock(state: FlockState, world: FlockWorld, dt: number, threat: Threat | null = null, mood: FlockMood = CALM): void {
  if (dt <= 0) return;
  const n = state.count;
  const { x, z, heading, speed, scale } = state;
  const grid = gridFor(state, world);
  grid.prevX.set(x);
  grid.prevZ.set(z);
  if (world.mobile) fillGrid(state, world, grid);
  const restShare = Math.max(mood.asleep, mood.huddle * 0.6);
  if (state.settled < 0) state.settled = restShare;
  else if (Math.abs(restShare - state.settled) > 0.3) {
    state.settled = restShare;
    for (let i = 0; i < n; i += 1) state.timer[i] = Math.min(state.timer[i], state.random() * 6);
  }

  for (let i = 0; i < n; i += 1) {
    state.timer[i] -= dt * (state.mode[i] === Mode.Seek || state.mode[i] === Mode.Gather || state.mode[i] === Mode.Flee ? 1 : mood.hurry);

    if (world.mobile) {
      // A camera brought down among the birds sends the nearest ones running.
      if (threat && Math.hypot(x[i] - threat.x, z[i] - threat.z) < threat.r) startle(state, i, headingTo(threat.x, threat.z, x[i], z[i]));
      // A running neighbour close by may set this bird off too, running the same way.
      state.calm[i] = Math.max(0, state.calm[i] - dt);
      if (state.mode[i] !== Mode.Flee && state.calm[i] === 0 && state.random() < STARTLE_RATE * dt) {
        forNeighbours(state, world, grid, i, (j) => {
          if (state.mode[i] === Mode.Flee || state.mode[j] !== Mode.Flee || speed[j] < WALK_SPEED) return;
          if (Math.hypot(x[j] - x[i], z[j] - z[i]) < STARTLE_RANGE) startle(state, i, heading[j] + (state.random() - 0.5) * 0.8);
        });
      }
    }

    if (state.timer[i] <= 0) nextActivity(state, world, i, mood);
    const mode = state.mode[i];

    let desiredSpeed = 0;
    let desiredHeading = heading[i];
    let turnRate = TURN_RATE;
    const pace = WALK_SPEED * (0.85 + state.seed[i] * 0.3) * scale[i] * mood.pace;
    if (mode === Mode.Wander) {
      desiredHeading = heading[i] + state.wanderTurn[i];
      // Wobble the path a little.
      state.wanderTurn[i] += (state.random() - 0.5) * 2 * dt;
      state.wanderTurn[i] *= 1 - Math.min(1, dt * 0.8);
      // Drift with the neighbours that are walking too: a flock moves loosely together.
      let ax = 0;
      let az = 0;
      forNeighbours(state, world, grid, i, (j) => {
        if (speed[j] < 0.05) return;
        ax += Math.sin(heading[j]);
        az += Math.cos(heading[j]);
      });
      if (ax !== 0 || az !== 0) desiredHeading += angleTo(desiredHeading, Math.atan2(ax, az)) * 0.25;
      const fromHome = Math.hypot(x[i] - state.homeX[i], z[i] - state.homeZ[i]);
      if (fromHome > LEASH) desiredHeading = headingTo(x[i], z[i], state.homeX[i], state.homeZ[i]);
      desiredSpeed = pace * 0.75;
    } else if (mode === Mode.Seek) {
      const dx = state.goalX[i] - x[i];
      const dz = state.goalZ[i] - z[i];
      const d = Math.hypot(dx, dz);
      if (d < 0.06) {
        state.mode[i] = Mode.Eat;
        state.hasFace[i] = 1;
        state.timer[i] = 5 + state.random() * 9;
      } else {
        desiredHeading = Math.atan2(dx, dz);
        // Slow down on arrival instead of overshooting.
        desiredSpeed = Math.min(pace, d * 2.2);
      }
    } else if (mode === Mode.Gather) {
      const dx = state.goalX[i] - x[i];
      const dz = state.goalZ[i] - z[i];
      const d = Math.hypot(dx, dz);
      // Close enough: a crowd forms round the spot rather than on it.
      if (d < 0.12 || (d < 0.45 && speed[i] < 0.03 && state.timer[i] < 4)) {
        state.mode[i] = Mode.Rest;
        state.timer[i] = 8 + state.random() * 16;
      } else {
        desiredHeading = Math.atan2(dx, dz);
        desiredSpeed = pace;
      }
    } else if (mode === Mode.Eat) {
      if (state.hasFace[i]) desiredHeading = state.goalFace[i];
    } else if (mode === Mode.Flee) {
      desiredHeading = state.goalFace[i];
      desiredSpeed = RUN_SPEED * scale[i];
      turnRate = TURN_RATE * 2.5;
    }
    if (!world.mobile) desiredSpeed = 0;

    // Look ahead and steer round birds and fittings in the way; slow behind a bird in front.
    if (world.mobile && desiredSpeed > 0) {
      const ahead = avoidance(state, world, grid, i, heading[i]);
      desiredHeading += ahead.turn;
      if (mode !== Mode.Flee) desiredSpeed *= ahead.slow;
    }

    // Turn at a limited rate; a fast bird turns wider.
    const turn = angleTo(heading[i], desiredHeading);
    const maxTurn = (turnRate / (1 + speed[i] * 1.5)) * dt;
    heading[i] += Math.max(-maxTurn, Math.min(maxTurn, turn));
    if (heading[i] > Math.PI) heading[i] -= TAU;
    else if (heading[i] < -Math.PI) heading[i] += TAU;

    // Walk slower while still turning hard, as a bird does.
    if (Math.abs(turn) > 1.2) desiredSpeed *= 0.35;
    const rate = desiredSpeed > speed[i] ? ACCEL : BRAKE;
    const change = desiredSpeed - speed[i];
    speed[i] += Math.max(-rate * dt, Math.min(rate * dt, change));

    x[i] += Math.sin(heading[i]) * speed[i] * dt;
    z[i] += Math.cos(heading[i]) * speed[i] * dt;
  }

  if (world.mobile) resolveContacts(state, world, grid);

  // The pose the shader draws, eased so nothing pops, from how far each bird really moved this step.
  for (let i = 0; i < n; i += 1) {
    const moved = Math.hypot(x[i] - grid.prevX[i], z[i] - grid.prevZ[i]);
    const actual = Math.min(moved / dt, RUN_SPEED * 1.5);
    const mode = state.mode[i];
    state.walk[i] = approach(state.walk[i], Math.min(1, actual / (WALK_SPEED * 0.8)), 10, dt);
    state.gait[i] = (state.gait[i] + (moved / (STRIDE * scale[i])) * Math.PI) % (TAU * 64);
    const pecking = mode === Mode.Eat || mode === Mode.Scratch || (mode === Mode.Idle && state.seed[i] > 0.4);
    state.feed[i] = approach(state.feed[i], pecking ? (mode === Mode.Scratch ? 0.5 : 1) : 0, 3, dt);
    const resting = mode === Mode.Rest;
    state.sit[i] = approach(state.sit[i], resting ? 1 : 0, resting ? 1.5 : 4, dt);
    state.scratch[i] = approach(state.scratch[i], mode === Mode.Scratch ? 1 : 0, 6, dt);
    // Wings beat when stretching, and for the first moment of some runs.
    const flapping = mode === Mode.Flap || (mode === Mode.Flee && state.flapRun[i] === 1 && state.timer[i] > 0.45);
    state.flap[i] = approach(state.flap[i], flapping ? 1 : 0, flapping ? 12 : 5, dt);
  }
}

/** Pushes overlapping birds apart, and birds out of the fittings and back inside the walls. */
function resolveContacts(state: FlockState, world: FlockWorld, grid: Grid) {
  const n = state.count;
  const { x, z, scale } = state;
  fillGrid(state, world, grid);
  for (let i = 0; i < n; i += 1) {
    const ri = BODY_RADIUS * scale[i];
    const c = column(grid, world, x[i]);
    const r = row(grid, world, z[i]);
    for (let rr = Math.max(0, r - 1); rr <= Math.min(grid.rows - 1, r + 1); rr += 1) {
      for (let cc = Math.max(0, c - 1); cc <= Math.min(grid.columns - 1, c + 1); cc += 1) {
        for (let j = grid.head[rr * grid.columns + cc]; j !== -1; j = grid.next[j]) {
          if (j <= i) continue;
          const dx = x[j] - x[i];
          const dz = z[j] - z[i];
          const min = ri + BODY_RADIUS * scale[j];
          const d2 = dx * dx + dz * dz;
          if (d2 >= min * min) continue;
          const d = Math.sqrt(d2);
          const push = (min - d) / 2;
          // Two birds on the same spot: split them along a fixed axis.
          const nx = d > 1e-6 ? dx / d : 1;
          const nz = d > 1e-6 ? dz / d : 0;
          // A bird walking into one standing still does more of the giving way.
          const wi = state.speed[i] > state.speed[j] ? 1.3 : state.speed[i] < state.speed[j] ? 0.7 : 1;
          const wj = 2 - wi;
          x[i] -= nx * push * wi;
          z[i] -= nz * push * wi;
          x[j] += nx * push * wj;
          z[j] += nz * push * wj;
        }
      }
    }
  }
  const { x0, x1, z0, z1 } = world.bounds;
  for (let i = 0; i < n; i += 1) {
    const ri = BODY_RADIUS * scale[i];
    for (const o of world.obstacles) {
      const dx = x[i] - o.x;
      const dz = z[i] - o.z;
      const min = o.r + ri;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2);
      const nx = d > 1e-6 ? dx / d : 1;
      const nz = d > 1e-6 ? dz / d : 0;
      x[i] = o.x + nx * min;
      z[i] = o.z + nz * min;
    }
    if (x[i] < x0) x[i] = x0;
    else if (x[i] > x1) x[i] = x1;
    if (z[i] < z0) z[i] = z0;
    else if (z[i] > z1) z[i] = z1;
  }
}

/** The walls and fittings of a floor shed as the flock sees them. */
export function floorWorld(input: {
  halfWidth: number;
  halfLength: number;
  feeders: ReadonlyArray<readonly [number, number]>;
  drinkers: ReadonlyArray<readonly [number, number]>;
  pans: ReadonlyArray<readonly [number, number, number]>;
  nipples: ReadonlyArray<readonly [number, number, number]>;
}): FlockWorld {
  const obstacles: Obstacle[] = [
    ...input.feeders.map(([x, z]) => ({ x, z, r: 0.22 })),
    ...input.drinkers.map(([x, z]) => ({ x, z, r: 0.2 })),
    ...input.pans.map(([x, , z]) => ({ x, z, r: 0.18 })),
  ];
  // Nipples hang overhead: the birds stand right under them to drink, with nothing to walk round.
  const nipples = input.nipples.filter((_, k) => k % 3 === 0).map(([x, , z]) => ({ x, z, r: 0 }));
  const count = input.feeders.length;
  const feed = [...obstacles.slice(0, count), ...obstacles.slice(count + input.drinkers.length)];
  const water = [...obstacles.slice(count, count + input.drinkers.length), ...nipples];
  const edge = 0.25;
  return {
    bounds: { x0: -input.halfWidth + edge, x1: input.halfWidth - edge, z0: -input.halfLength + edge, z1: input.halfLength - edge },
    obstacles,
    feed,
    water,
    mobile: true,
  };
}
