import { describe, expect, it } from 'vitest';
import { BODY_RADIUS, LEASH, Mode, RUN_SPEED, angleTo, createFlock, floorWorld, stepFlock, type FlockWorld } from '@/components/farm/scene/flockSim';
import { buildInteriorLayout } from '@/components/farm/scene/shedLayout';

const shed = () => {
  const interior = buildInteriorLayout({ length: 14, width: 7, birdType: 'broiler', feedingSystem: 'manual', cageTiers: 3, birds: 1054, quality: 'balanced' });
  const world = floorWorld({ halfWidth: 3.5, halfLength: 7, ...interior });
  const flock = createFlock(interior.birds.map((bird) => ({ x: bird.position[0], z: bird.position[2], yaw: bird.yaw, scale: bird.scale })), 7);
  return { interior, world, flock };
};

const run = (seconds: number, step: (dt: number) => void, dt = 1 / 30) => {
  for (let t = 0; t < seconds; t += dt) step(dt);
};

describe('the flock simulation', () => {
  it('keeps every bird inside the walls and out of the fittings', () => {
    const { world, flock } = shed();
    run(40, (dt) => stepFlock(flock, world, dt));
    for (let i = 0; i < flock.count; i += 1) {
      expect(flock.x[i]).toBeGreaterThanOrEqual(world.bounds.x0 - 1e-4);
      expect(flock.x[i]).toBeLessThanOrEqual(world.bounds.x1 + 1e-4);
      expect(flock.z[i]).toBeGreaterThanOrEqual(world.bounds.z0 - 1e-4);
      expect(flock.z[i]).toBeLessThanOrEqual(world.bounds.z1 + 1e-4);
      for (const o of world.obstacles) {
        // Pushed out of every fitting; a later bird-to-bird push may nudge it a few cm back.
        expect(Math.hypot(flock.x[i] - o.x, flock.z[i] - o.z)).toBeGreaterThan(o.r + BODY_RADIUS * flock.scale[i] - 0.05);
      }
    }
  });

  it('pushes birds apart instead of letting them stand inside each other', () => {
    const world: FlockWorld = { bounds: { x0: -5, x1: 5, z0: -5, z1: 5 }, obstacles: [], feed: [], water: [], mobile: true };
    const flock = createFlock(Array.from({ length: 20 }, () => ({ x: 0, z: 0, yaw: 0, scale: 1 })), 3);
    run(2, (dt) => stepFlock(flock, world, dt));
    let closest = Infinity;
    for (let i = 0; i < flock.count; i += 1) {
      for (let j = i + 1; j < flock.count; j += 1) closest = Math.min(closest, Math.hypot(flock.x[i] - flock.x[j], flock.z[i] - flock.z[j]));
    }
    expect(closest).toBeGreaterThan(BODY_RADIUS * 2 * 0.8);
  });

  it('moves about: birds walk, eat and rest, but stay near their place', () => {
    const { world, flock } = shed();
    const seen = new Set<number>();
    let walked = 0;
    run(60, (dt) => {
      stepFlock(flock, world, dt);
      for (let i = 0; i < flock.count; i += 1) {
        seen.add(flock.mode[i]);
        walked += flock.speed[i] * dt;
      }
    });
    expect(seen).toContain(Mode.Wander);
    expect(seen).toContain(Mode.Seek);
    expect(seen).toContain(Mode.Eat);
    expect(seen).toContain(Mode.Rest);
    expect(walked / flock.count).toBeGreaterThan(0.5);
    for (let i = 0; i < flock.count; i += 1) {
      expect(Math.hypot(flock.x[i] - flock.homeX[i], flock.z[i] - flock.homeZ[i])).toBeLessThan(LEASH + 3.5);
    }
  });

  it('never moves faster than a run, nor turns in a single step', () => {
    const { world, flock } = shed();
    const before = Float32Array.from(flock.heading);
    const dt = 1 / 60;
    let fastest = 0;
    let sharpest = 0;
    for (let k = 0; k < 300; k += 1) {
      before.set(flock.heading);
      stepFlock(flock, world, dt, { x: 0, z: 0, r: 1.2 });
      for (let i = 0; i < flock.count; i += 1) {
        fastest = Math.max(fastest, flock.speed[i] / (RUN_SPEED * flock.scale[i]));
        sharpest = Math.max(sharpest, Math.abs(angleTo(before[i], flock.heading[i])));
      }
    }
    expect(fastest).toBeLessThanOrEqual(1 + 1e-5);
    expect(fastest).toBeGreaterThan(0.5); // the birds under the camera did run
    expect(sharpest).toBeLessThan(0.2);
  });

  it('sends birds away from a camera held low over the litter', () => {
    const world: FlockWorld = { bounds: { x0: -5, x1: 5, z0: -5, z1: 5 }, obstacles: [], feed: [], water: [], mobile: true };
    const flock = createFlock([{ x: 0.3, z: 0, yaw: 0, scale: 1 }], 1);
    run(1.5, (dt) => stepFlock(flock, world, dt, { x: 0, z: 0, r: 1 }));
    expect(flock.x[0]).toBeGreaterThan(0.6);
  });

  it('keeps caged birds in place', () => {
    const world: FlockWorld = { bounds: { x0: -5, x1: 5, z0: -5, z1: 5 }, obstacles: [], feed: [], water: [], mobile: false };
    const flock = createFlock([{ x: 1, z: 2, yaw: 0.5, scale: 0.8 }, { x: 1.05, z: 2, yaw: 0.5, scale: 0.8 }], 1);
    run(30, (dt) => stepFlock(flock, world, dt, { x: 1, z: 2, r: 2 }));
    expect([flock.x[0], flock.z[0], flock.x[1]]).toEqual([1, 2, Math.fround(1.05)]);
    expect(flock.walk[0]).toBe(0);
  });

  it('repeats exactly from the same seed', () => {
    const a = shed();
    const b = shed();
    run(5, (dt) => {
      stepFlock(a.flock, a.world, dt);
      stepFlock(b.flock, b.world, dt);
    });
    expect(Array.from(a.flock.x)).toEqual(Array.from(b.flock.x));
  });

  it('steps round a bird coming the other way instead of walking into it', () => {
    const world: FlockWorld = { bounds: { x0: -5, x1: 5, z0: -5, z1: 5 }, obstacles: [], feed: [], water: [], mobile: true };
    const flock = createFlock([{ x: 0, z: -1.2, yaw: 0, scale: 1 }, { x: 0.02, z: 1.2, yaw: Math.PI, scale: 1 }], 5);
    const send = (i: number, gz: number) => {
      flock.mode[i] = Mode.Seek;
      flock.timer[i] = 30;
      flock.goalX[i] = flock.x[i];
      flock.goalZ[i] = gz;
    };
    send(0, 1.4);
    send(1, -1.4);
    let closest = Infinity;
    run(14, (dt) => {
      stepFlock(flock, world, dt);
      closest = Math.min(closest, Math.hypot(flock.x[0] - flock.x[1], flock.z[0] - flock.z[1]));
    });
    // They pass (each ends past the other) and never press into each other.
    expect(flock.z[0]).toBeGreaterThan(flock.z[1]);
    expect(closest).toBeGreaterThan(BODY_RADIUS * 2 * 0.9);
  });

  it('spreads a fright: a running bird sets its close neighbours off', () => {
    const world: FlockWorld = { bounds: { x0: -5, x1: 5, z0: -5, z1: 5 }, obstacles: [], feed: [], water: [], mobile: true };
    const flock = createFlock(
      Array.from({ length: 6 }, (_, k) => ({ x: (k % 3) * 0.3, z: Math.floor(k / 3) * 0.3, yaw: 0, scale: 1 })),
      9
    );
    for (let i = 0; i < flock.count; i += 1) {
      flock.mode[i] = Mode.Idle;
      flock.timer[i] = 30;
    }
    // Only the first bird sees the threat.
    run(0.2, (dt) => stepFlock(flock, world, dt, { x: -0.3, z: 0, r: 0.35 }));
    let ran = 0;
    run(1.2, (dt) => {
      stepFlock(flock, world, dt);
      ran = Math.max(ran, Array.from(flock.mode).filter((m) => m === Mode.Flee).length);
    });
    expect(ran).toBeGreaterThan(1);
  });

  it('scratches the litter and flaps its wings now and then', () => {
    const { world, flock } = shed();
    let scratched = 0;
    let flapped = 0;
    run(40, (dt) => {
      stepFlock(flock, world, dt);
      for (let i = 0; i < flock.count; i += 1) {
        scratched = Math.max(scratched, flock.scratch[i]);
        flapped = Math.max(flapped, flock.flap[i]);
      }
    });
    expect(scratched).toBeGreaterThan(0.8);
    expect(flapped).toBeGreaterThan(0.8);
  });
});
