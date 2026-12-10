/**
 * The flock's movement, kept free of three.js so it can be unit tested. Each bird is a small agent on the litter:
 * it stands and pecks, wanders, walks to a feeder or drinker to eat, or sits to rest, on its own timer. Steering
 * turns it at a limited rate and speeds it up and down with a limited acceleration, so it never snaps round or
 * starts at full speed. Birds push each other apart, walk round the fittings and stay inside the walls. A camera
 * brought down among them makes the nearest birds hurry out of the way.
 *
 * Caged birds do not move; they only switch between eating at the trough and looking about.
 *
 * Everything lives in flat typed arrays so a flock of 1,200 costs well under a millisecond per frame.
 */

export const Mode = {
  Idle: 0,
  Wander: 1,
  Seek: 2,
  Eat: 3,
  Rest: 4,
  Flee: 5,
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
  /** Places to eat or drink: fittings to stand round, or points under a nipple line (r 0). */
  food: Obstacle[];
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
const CELL = 0.5;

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
  /** Stride phase in radians: advances with distance walked, so the feet do not slide. */
  readonly gait: Float32Array;
  /** 0 standing, 1 walking at full pace (smoothed). */
  readonly walk: Float32Array;
  /** 0 to 1: how much of the time the head is down pecking (smoothed). */
  readonly feed: Float32Array;
  /** 0 standing, 1 sitting on the litter (smoothed). */
  readonly sit: Float32Array;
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
function nextActivity(state: FlockState, world: FlockWorld, i: number) {
  const random = state.random;
  state.hasFace[i] = 0;
  if (!world.mobile) {
    // Caged: eat at the trough, then look about.
    const eating = state.mode[i] !== Mode.Eat;
    state.mode[i] = eating ? Mode.Eat : Mode.Idle;
    state.timer[i] = eating ? 4 + random() * 8 : 3 + random() * 6;
    return;
  }
  const roll = random();
  if (roll < 0.3) {
    state.mode[i] = Mode.Idle; // stand and peck at the litter, or look about
    state.timer[i] = 2 + random() * 5;
  } else if (roll < 0.62) {
    state.mode[i] = Mode.Wander;
    state.timer[i] = 2 + random() * 4;
    state.wanderTurn[i] = (random() - 0.5) * 1.2;
  } else if (roll < 0.88 && pickFood(state, world, i)) {
    state.mode[i] = Mode.Seek;
    state.timer[i] = 18; // give up if it cannot get there
  } else {
    state.mode[i] = Mode.Rest;
    state.timer[i] = 6 + random() * 14;
  }
}

/** Chooses one of the nearer food places and a spot at its rim to stand; false when none is in reach. */
function pickFood(state: FlockState, world: FlockWorld, i: number): boolean {
  if (world.food.length === 0) return false;
  const hx = state.homeX[i];
  const hz = state.homeZ[i];
  let best: Obstacle | null = null;
  let bestScore = Infinity;
  for (const food of world.food) {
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

/** Reusable spatial hash for the neighbour search. */
interface Grid {
  head: Int32Array;
  next: Int32Array;
  columns: number;
  rows: number;
}
const grids = new WeakMap<FlockState, Grid>();

function gridFor(state: FlockState, world: FlockWorld): Grid {
  const columns = Math.max(1, Math.ceil((world.bounds.x1 - world.bounds.x0) / CELL) + 1);
  const rows = Math.max(1, Math.ceil((world.bounds.z1 - world.bounds.z0) / CELL) + 1);
  let grid = grids.get(state);
  if (!grid || grid.columns !== columns || grid.rows !== rows) {
    grid = { head: new Int32Array(columns * rows), next: new Int32Array(state.count), columns, rows };
    grids.set(state, grid);
  }
  return grid;
}

const column = (grid: Grid, world: FlockWorld, x: number) => Math.min(grid.columns - 1, Math.max(0, Math.floor((x - world.bounds.x0) / CELL)));
const row = (grid: Grid, world: FlockWorld, z: number) => Math.min(grid.rows - 1, Math.max(0, Math.floor((z - world.bounds.z0) / CELL)));

/** Advances the flock by dt seconds (clamp dt before calling: a stalled tab should not teleport birds). */
export function stepFlock(state: FlockState, world: FlockWorld, dt: number, threat: Threat | null = null): void {
  if (dt <= 0) return;
  const n = state.count;
  const { x, z, heading, speed, scale } = state;

  for (let i = 0; i < n; i += 1) {
    state.timer[i] -= dt;

    // A camera brought down among the birds sends the nearest ones scurrying.
    if (world.mobile && threat) {
      const d = Math.hypot(x[i] - threat.x, z[i] - threat.z);
      if (d < threat.r) {
        state.mode[i] = Mode.Flee;
        state.timer[i] = 0.6 + state.random() * 0.6;
        state.goalFace[i] = headingTo(threat.x, threat.z, x[i], z[i]);
        state.hasFace[i] = 1;
      }
    }

    if (state.timer[i] <= 0) nextActivity(state, world, i);
    const mode = state.mode[i];

    let desiredSpeed = 0;
    let desiredHeading = heading[i];
    let turnRate = TURN_RATE;
    const pace = WALK_SPEED * (0.85 + state.seed[i] * 0.3) * scale[i];
    if (mode === Mode.Wander) {
      desiredHeading = heading[i] + state.wanderTurn[i];
      // Wobble the path a little.
      state.wanderTurn[i] += (state.random() - 0.5) * 2 * dt;
      state.wanderTurn[i] *= 1 - Math.min(1, dt * 0.8);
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
    } else if (mode === Mode.Eat) {
      if (state.hasFace[i]) desiredHeading = state.goalFace[i];
    } else if (mode === Mode.Flee) {
      desiredHeading = state.goalFace[i];
      desiredSpeed = RUN_SPEED * scale[i];
      turnRate = TURN_RATE * 2.5;
    }
    if (!world.mobile) desiredSpeed = 0;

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

    // The pose the shader draws, eased so nothing pops.
    state.walk[i] = approach(state.walk[i], Math.min(1, speed[i] / (WALK_SPEED * 0.8)), 10, dt);
    state.gait[i] = (state.gait[i] + (speed[i] / (STRIDE * scale[i])) * Math.PI * dt) % (TAU * 64);
    const pecking = state.mode[i] === Mode.Eat || (state.mode[i] === Mode.Idle && state.seed[i] > 0.4);
    state.feed[i] = approach(state.feed[i], pecking ? 1 : 0, 3, dt);
    const resting = state.mode[i] === Mode.Rest;
    state.sit[i] = approach(state.sit[i], resting ? 1 : 0, resting ? 1.5 : 4, dt);
  }

  if (world.mobile) resolveContacts(state, world);
}

/** Pushes overlapping birds apart, and birds out of the fittings and back inside the walls. */
function resolveContacts(state: FlockState, world: FlockWorld) {
  const n = state.count;
  const { x, z, scale } = state;
  const grid = gridFor(state, world);
  grid.head.fill(-1);
  for (let i = 0; i < n; i += 1) {
    const cell = row(grid, world, z[i]) * grid.columns + column(grid, world, x[i]);
    grid.next[i] = grid.head[cell];
    grid.head[cell] = i;
  }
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
  const edge = 0.25;
  return {
    bounds: { x0: -input.halfWidth + edge, x1: input.halfWidth - edge, z0: -input.halfLength + edge, z1: input.halfLength - edge },
    obstacles,
    food: [...obstacles, ...nipples],
    mobile: true,
  };
}
