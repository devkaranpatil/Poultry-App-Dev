import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';
import { InstancedPart } from './instancing';
import { InstanceSet, addSegment } from './instanceSet';
import { geo } from './sceneGeometry';
import { CAGE, FITTING_CAP, PLINTH, type InteriorLayout, type RenderQuality, type ShedLayout } from './shedLayout';
import { bellDrinkerGeometry, hopperGeometry, hoverBrooderGeometry, panFeederGeometry, siloGeometry, tubeFeederGeometry, waterTankGeometry } from './fittingGeometry';
import type { BirdType, HousingSystem } from '@/types/farm';
import type { DayClock } from '@/lib/dayClock';
import type { EnvironmentId } from '@/lib/sceneEnvironment';
import { chickenGeometry } from './birdShape';
import { softSpot } from './softSpot';
import { CALM, moodAt } from './flockMood';
import { liveSky } from './liveSky';
import { createFlock, floorWorld, startleFlock, stepFlock, type FlockState, type FlockWorld, type Threat } from './flockSim';
import { createMotionDepthMaterial, createMotionMaterial, flockFeeling, useSceneClock } from './sceneMaterials';
import { createConcreteMaterial, createLitterMaterial } from './shedMaterials';
import { metrePlane, useDisposal } from './structureHelpers';

/**
 * Inside the shed, laid out by buildInteriorLayout (shedLayout.ts): the litter or cage floor, the flock, the A-type
 * cages, the feeders and drinkers, and outside, the feed silo and the water tank.
 */

/** The top of the litter, where floor birds and fittings stand. */
export const LITTER_TOP = PLINTH + 0.03;

/* ------------------------------------------------------------------------------------------------ floor */

/** Deep litter for a floor flock; a concrete floor with a manure strip under each cage row for layers in cages. */
export function LitterFloor({ layout, interior, quality }: { layout: ShedLayout; interior: InteriorLayout; quality: RenderQuality }) {
  const width = layout.halfWidth * 2 - 0.24;
  const length = layout.halfLength * 2 - 0.24;
  const built = useMemo(
    () => ({
      floor: metrePlane(width, length),
      litter: createLitterMaterial(quality),
      concrete: createConcreteMaterial(),
      manure: new THREE.MeshStandardMaterial({ color: '#5a4630', roughness: 1 }),
    }),
    [width, length, quality]
  );
  const items = useMemo(() => Object.values(built), [built]);
  useDisposal(items);
  if (interior.mode === 'cage') {
    return (
      <group name="cages-floor">
        <mesh geometry={built.floor} material={built.concrete} rotation={[-Math.PI / 2, 0, 0]} position={[0, PLINTH + 0.005, 0]} receiveShadow />
        {interior.cageRows.map((row) => (
          <mesh key={row.x} material={built.manure} rotation={[-Math.PI / 2, 0, 0]} position={[row.x, PLINTH + 0.01, (row.z0 + row.z1) / 2]} receiveShadow>
            <planeGeometry args={[row.tiers[0].outer * 2, row.z1 - row.z0]} />
          </mesh>
        ))}
      </group>
    );
  }
  return (
    <group name="litter">
      <mesh geometry={built.floor} material={built.litter} rotation={[-Math.PI / 2, 0, 0]} position={[0, LITTER_TOP, 0]} receiveShadow />
    </group>
  );
}

/* ------------------------------------------------------------------------------------------------ birds */

/** Where the simulation's birds are drawn, and the shed they move about in. */
function flockWorld(layout: ShedLayout, interior: InteriorLayout): FlockWorld {
  if (interior.mode === 'floor') return floorWorld({ halfWidth: layout.halfWidth, halfLength: layout.halfLength, ...interior });
  return { bounds: { x0: -layout.halfWidth, x1: layout.halfWidth, z0: -layout.halfLength, z1: layout.halfLength }, obstacles: [], feed: [], water: [], mobile: false };
}

/** Writes the simulated birds into the instance matrices (position, heading, size) and the shader's pose data. */
function writePose(flock: FlockState, heights: Float32Array, matrices: THREE.InstancedBufferAttribute, motion: THREE.InstancedBufferAttribute, pose: THREE.InstancedBufferAttribute) {
  const m = matrices.array as Float32Array;
  const p = motion.array as Float32Array;
  const s = pose.array as Float32Array;
  for (let i = 0; i < flock.count; i += 1) {
    const scale = flock.scale[i];
    const c = Math.cos(flock.heading[i]) * scale;
    const n = Math.sin(flock.heading[i]) * scale;
    const o = i * 16;
    // A turn about y (0 faces +z), then uniform scale, column by column.
    m[o] = c;
    m[o + 1] = 0;
    m[o + 2] = -n;
    m[o + 3] = 0;
    m[o + 4] = 0;
    m[o + 5] = scale;
    m[o + 6] = 0;
    m[o + 7] = 0;
    m[o + 8] = n;
    m[o + 9] = 0;
    m[o + 10] = c;
    m[o + 11] = 0;
    m[o + 12] = flock.x[i];
    m[o + 13] = heights[i];
    m[o + 14] = flock.z[i];
    m[o + 15] = 1;
    p[i * 4] = flock.seed[i];
    p[i * 4 + 1] = flock.gait[i];
    p[i * 4 + 2] = flock.walk[i];
    p[i * 4 + 3] = flock.feed[i];
    s[i * 3] = flock.sit[i];
    s[i * 3 + 1] = flock.scratch[i];
    s[i * 3 + 2] = flock.flap[i];
  }
  matrices.needsUpdate = true;
  motion.needsUpdate = true;
  pose.needsUpdate = true;
}

/** A camera lower than this over the litter (metres) makes the birds under it move away. */
const CAMERA_SCARE_HEIGHT = 1.3;
/** Longest step the flock takes in one frame, so a stalled tab does not send birds through the walls. */
const FLOCK_MAX_STEP = 0.1;

/**
 * The flock: up to BIRD_CAP birds as two instanced meshes, in the breed's colours. Floor birds are simulated
 * (flockSim.ts): they wander, scratch the litter, flap, walk to the feeders and drinkers and eat there, sit to rest,
 * steer round each other and the fittings, and run when the camera comes down among them. Caged birds stay put and
 * take turns at the trough. The simulation sets where each bird stands and faces; the 'flock' shader poses its legs,
 * head and body. With reduced motion asked for, the birds stand still.
 */
/** The hour, the weather and the place the flock answers to; without it the birds behave as on a mild morning. */
export interface FlockDay {
  clock: DayClock;
  environment: EnvironmentId;
  bird: BirdType;
  housing: HousingSystem;
}

export function BirdFlock({ layout, interior, quality, day }: { layout: ShedLayout; interior: InteriorLayout; quality: RenderQuality; day?: FlockDay }) {
  const bird = day?.bird ?? 'broiler';
  const still = usePrefersReducedMotion();
  useSceneClock(!still);
  const camera = useThree((state) => state.camera);
  const groupRef = useRef<THREE.Group>(null);
  const walk = interior.mode === 'floor' ? 1 : 0;

  const built = useMemo(() => {
    const count = interior.birds.length;
    const shape = chickenGeometry(quality, bird);
    const body = shape.body.clone();
    const details = shape.details.clone();
    const dynamic = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(count * size), size).setUsage(THREE.DynamicDrawUsage);
    const matrices = dynamic(16);
    const motion = dynamic(4);
    const pose = dynamic(3);
    for (const geometry of [body, details]) {
      geometry.setAttribute('aMotion', motion);
      geometry.setAttribute('aPose', pose);
    }
    const colors = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
    const white = new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3);
    const colour = new THREE.Color();
    const ground = interior.mode === 'cage' ? 0 : LITTER_TOP;
    const heights = new Float32Array(count);
    interior.birds.forEach((bird, i) => {
      colour.set(bird.color);
      colors.setXYZ(i, colour.r, colour.g, colour.b);
      heights[i] = bird.position[1] + ground;
    });
    const flock = createFlock(
      interior.birds.map((bird) => ({ x: bird.position[0], z: bird.position[2], yaw: bird.yaw, scale: bird.scale })),
      count * 131 + Math.round(layout.halfLength * 100)
    );
    const world = flockWorld(layout, interior);
    writePose(flock, heights, matrices, motion, pose);

    const materials = still
      ? {
          body: new THREE.MeshStandardMaterial({ roughness: 0.92, vertexColors: true }),
          details: new THREE.MeshStandardMaterial({ roughness: 0.6, vertexColors: true }),
          shadow: undefined,
        }
      : {
          body: createMotionMaterial('flock', { roughness: 0.92, vertexColors: true }, { walk, feathers: quality !== 'lite' }),
          details: createMotionMaterial('flock', { roughness: 0.6, vertexColors: true }, { walk }),
          // The shadows move with the birds.
          shadow: createMotionDepthMaterial('flock', { walk }),
        };

    const make = (name: string, geometry: THREE.BufferGeometry, material: THREE.Material, tint: THREE.InstancedBufferAttribute) => {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.name = name;
      mesh.instanceMatrix = matrices;
      mesh.instanceColor = tint;
      mesh.frustumCulled = false;
      mesh.userData.instanceCount = count;
      return mesh;
    };
    const bodies = make('birds-bodies', body, materials.body, colors);
    bodies.castShadow = true;
    if (materials.shadow) bodies.customDepthMaterial = materials.shadow;
    const parts = make('birds-details', details, materials.details, white);
    // The soft dark patch where a bird meets the litter, which the sun's shadow alone leaves out in the shade.
    const patch = new THREE.PlaneGeometry(0.42, 0.5).rotateX(-Math.PI / 2).translate(0, 0.006, 0);
    const patchMaterial = new THREE.MeshBasicMaterial({ color: '#1a120a', alphaMap: softSpot(), transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 });
    const shade = make('birds-shade', patch, patchMaterial, white);
    shade.visible = walk === 1 && quality !== 'lite';
    return { shade, count, flock, world, heights, matrices, motion, pose, bodies, parts, disposables: [bodies, parts, shade, body, details, patch, patchMaterial, ...[materials.body, materials.details, materials.shadow].filter((m): m is NonNullable<typeof m> => m !== undefined)] };
  }, [interior, layout, quality, still, walk, bird]);
  useDisposal(built.disposables);

  const threat = useRef<Threat>({ x: 0, z: 0, r: 0.9 });
  const local = useMemo(() => new THREE.Vector3(), []);
  const strikes = useRef(liveSky.strikes);
  useFrame((_, delta) => {
    const now = day?.clock.get();
    const mood = day && now ? moodAt({ ...now, daylight: liveSky.daylight, lamps: liveSky.lamps, environment: day.environment, bird: day.bird, housing: day.housing }) : CALM;
    flockFeeling.uHeat.value = mood.heat;
    flockFeeling.uAsleep.value = mood.asleep;
    if (still || built.count === 0) return;
    if (strikes.current !== liveSky.strikes) {
      strikes.current = liveSky.strikes;
      if (day) startleFlock(built.flock, built.world, 0.55);
    }
    const dt = Math.min(delta, FLOCK_MAX_STEP);
    let scare: Threat | null = null;
    const group = groupRef.current;
    if (built.world.mobile && group) {
      local.copy(camera.position);
      group.worldToLocal(local);
      if (local.y - LITTER_TOP < CAMERA_SCARE_HEIGHT) {
        threat.current.x = local.x;
        threat.current.z = local.z;
        scare = threat.current;
      }
    }
    stepFlock(built.flock, built.world, dt, scare, mood);
    writePose(built.flock, built.heights, built.matrices, built.motion, built.pose);
  });

  if (built.count === 0) return null;
  return (
    <group ref={groupRef} name="birds-flock" userData={{ birdsShown: interior.birdsShown, birdsTotal: interior.birdsTotal }}>
      <primitive object={built.bodies} />
      <primitive object={built.parts} />
      <primitive object={built.shade} />
    </group>
  );
}

/* ------------------------------------------------------------------------------------------------ cages */

/**
 * A-type layer cages: on each row, every tier is a long wire cage on both faces of the A, divided into cells, on
 * galvanised A-frame legs. Drawn translucent so the birds inside show.
 */
export function CageRows({ interior, quality }: { interior: InteriorLayout; quality: RenderQuality }) {
  const sets = useMemo(() => {
    const cages = new InstanceSet();
    const dividers = new InstanceSet();
    const legs = new InstanceSet();
    const cap = FITTING_CAP[quality] * 3;
    const perRow = Math.max(1, interior.cageRows.length * interior.cageRows[0]?.tiers.length * 2 || 1);
    for (const row of interior.cageRows) {
      const length = row.z1 - row.z0;
      const centre = (row.z0 + row.z1) / 2;
      const top = row.tiers[row.tiers.length - 1].y + CAGE.height;
      for (const side of [-1, 1]) {
        for (const tier of row.tiers) {
          const x = row.x + side * (tier.inner + CAGE.depth / 2);
          cages.add([x, tier.y + CAGE.height / 2, centre], [CAGE.depth, CAGE.height, length]);
          // Cell partitions every 45 cm (four birds to an 18 in cage), fewer when the shed is long.
          const cells = Math.max(1, Math.min(Math.round(length / 0.45), Math.floor(cap / perRow)));
          for (let i = 0; i <= cells; i += 1) {
            dividers.add([x, tier.y + CAGE.height / 2, row.z0 + (i * length) / cells], [CAGE.depth, CAGE.height, 0.006]);
          }
        }
        const foot = row.x + side * row.tiers[0].outer;
        const apex = row.x + side * CAGE.gap;
        const frames = Math.max(2, Math.round(length / 1.2) + 1);
        for (let i = 0; i < frames; i += 1) {
          const z = row.z0 + (i * length) / (frames - 1);
          addSegment(legs, [foot, PLINTH, z], [apex, top + 0.05, z], 0.012);
        }
      }
      addSegment(legs, [row.x, top + 0.05, row.z0], [row.x, top + 0.05, row.z1], 0.015);
    }
    return { cages, dividers, legs };
  }, [interior, quality]);
  const materials = useMemo(
    () => ({
      cage: new THREE.MeshStandardMaterial({ color: '#b7bec4', metalness: 0.4, roughness: 0.5, transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
      wire: new THREE.MeshStandardMaterial({ color: '#a7afb6', metalness: 0.45, roughness: 0.45, transparent: true, opacity: 0.7 }),
      leg: new THREE.MeshStandardMaterial({ color: '#8b949c', metalness: 0.45, roughness: 0.45 }),
    }),
    []
  );
  const items = useMemo(() => Object.values(materials), [materials]);
  useDisposal(items);
  return (
    <group name="cages-rows" userData={{ rows: interior.cageRows.length, tiers: interior.cageRows[0]?.tiers.length ?? 0 }}>
      <InstancedPart name="cages-boxes" set={sets.cages} geometry={geo.box()} material={materials.cage} renderOrder={2} />
      <InstancedPart name="cages-dividers" set={sets.dividers} geometry={geo.box()} material={materials.wire} />
      <InstancedPart name="cages-legs" set={sets.legs} geometry={geo.cylinder()} material={materials.leg} castShadow />
    </group>
  );
}

/* ------------------------------------------------------------------------------------------------ feeding */

/**
 * Manual: hanging tube feeders and bell drinkers. Semi-automatic: pan feeders in rows and nipple lines. Automatic:
 * pans on an auger line fed from a hopper and the silo, and nipple lines with regulators. Cages: a trough along every
 * tier and a nipple line inside it, with a feed trolley on each row when automatic.
 */
export function FeedingModel({ layout, interior, automatic }: { layout: ShedLayout; interior: InteriorLayout; automatic: boolean }) {
  const ground = interior.mode === 'cage' ? PLINTH : LITTER_TOP;
  const sets = useMemo(() => {
    const feeders = new InstanceSet();
    const drinkers = new InstanceSet();
    const panSet = new InstanceSet();
    const hoppers = new InstanceSet();
    const red = new InstanceSet();
    const steel = new InstanceSet();
    const pipes = new InstanceSet();
    const feed = new InstanceSet();
    const hang = Math.max(layout.eavesHeight - 0.05, 1);
    // Each fitting turned a little, so the rows do not look stamped.
    const turn = (x: number, z: number) => ((Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1) * Math.PI;
    for (const [x, z] of interior.feeders) {
      feeders.add([x, ground, z], 1, '#ffffff', turn(x, z));
      addSegment(pipes, [x, ground + 0.54, z], [x, hang, z], 0.004);
    }
    for (const [x, z] of interior.drinkers) {
      drinkers.add([x, ground, z], 1, '#ffffff', turn(x, z));
      addSegment(pipes, [x, ground + 0.38, z], [x, hang, z], 0.006);
    }
    for (const line of interior.panLines) {
      if (line.y > 0) {
        addSegment(steel, [line.x, ground + line.y, line.z0], [line.x, ground + line.y, line.z1], 0.03);
        addSegment(pipes, [line.x, ground + line.y, line.z0], [line.x, hang, line.z0], 0.004);
        addSegment(pipes, [line.x, ground + line.y, line.z1], [line.x, hang, line.z1], 0.004);
      }
    }
    for (const [x, , z] of interior.pans) {
      panSet.add([x, ground, z], 1, '#ffffff', turn(x, z));
      const line = interior.panLines.find((candidate) => candidate.x === x);
      if (line && line.y > 0) addSegment(pipes, [x, ground + 0.12, z], [x, ground + line.y, z], 0.015);
    }
    for (const line of interior.nippleLines) {
      const y = interior.mode === 'cage' ? line.y : ground + line.y;
      steel.add([line.x, y, (line.z0 + line.z1) / 2], [0.025, 0.025, line.z1 - line.z0]);
      if (interior.mode !== 'cage') {
        addSegment(pipes, [line.x, y, line.z0], [line.x, hang, line.z0], 0.004);
        red.add([line.x, y + 0.04, line.z1 + 0.1], [0.06, 0.08, 0.08]);
      }
    }
    for (const [x, y, z] of interior.nipples) red.add([x, interior.mode === 'cage' ? y : ground + y, z], [0.008, 0.03, 0.008]);
    for (const trough of interior.troughs) {
      const length = trough.z1 - trough.z0;
      steel.add([trough.x, trough.y, (trough.z0 + trough.z1) / 2], [CAGE.trough, 0.07, length]);
      feed.add([trough.x, trough.y + 0.03, (trough.z0 + trough.z1) / 2], [CAGE.trough * 0.8, 0.02, length]);
    }
    for (const [x, y, z] of interior.hoppers) {
      // Cage rows have the feed trolley; floor lines a square hopper with its boot where the old box's base was.
      if (interior.mode === 'cage') steel.add([x, y, z], [1.6, 0.4, 0.5]);
      else hoppers.add([x, ground + y - 0.25, z], 1);
    }
    // The trolley runs on a rail along the top of each cage row.
    if (interior.mode === 'cage' && interior.hoppers.length > 0) {
      for (const row of interior.cageRows) {
        const top = row.tiers[row.tiers.length - 1].y + CAGE.height + 0.06;
        for (const side of [-1, 1]) steel.add([row.x + side * 0.7, top, (row.z0 + row.z1) / 2], [0.04, 0.04, row.z1 - row.z0]);
      }
    }
    return { feeders, drinkers, panSet, hoppers, red, steel, pipes, feed };
  }, [interior, layout.eavesHeight, ground]);

  const materials = useMemo(
    () => ({
      // The shaped fittings carry their own colours (fittingGeometry.ts); moulded plastic, a little glossy.
      fitting: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, side: THREE.DoubleSide }),
      red: new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.5 }),
      steel: new THREE.MeshStandardMaterial({ color: '#b3bac0', metalness: 0.45, roughness: 0.4 }),
      pipe: new THREE.MeshStandardMaterial({ color: '#9aa3a8', metalness: 0.4, roughness: 0.5 }),
      feed: new THREE.MeshStandardMaterial({ color: '#c9a35a', roughness: 1 }),
      silo: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.38 }),
    }),
    []
  );
  const items = useMemo(() => Object.values(materials), [materials]);
  useDisposal(items);

  return (
    <group name="feeding-model" userData={{ feeders: interior.feeders.length, drinkers: interior.drinkers.length, pans: interior.pans.length, nipples: interior.nipples.length }}>
      <InstancedPart name="feeding-plastic" set={sets.feeders} geometry={tubeFeederGeometry()} material={materials.fitting} castShadow />
      <InstancedPart name="feeding-drinkers" set={sets.drinkers} geometry={bellDrinkerGeometry()} material={materials.fitting} castShadow />
      <InstancedPart name="feeding-pans" set={sets.panSet} geometry={panFeederGeometry()} material={materials.fitting} castShadow />
      <InstancedPart name="feeding-hoppers" set={sets.hoppers} geometry={hopperGeometry()} material={materials.silo} castShadow />
      <InstancedPart name="feeding-nipples" set={sets.red} geometry={geo.cylinderRound()} material={materials.red} castShadow />
      <InstancedPart name="feeding-lines" set={sets.steel} geometry={geo.box()} material={materials.steel} castShadow />
      <InstancedPart name="feeding-pipes" set={sets.pipes} geometry={geo.cylinder()} material={materials.pipe} />
      <InstancedPart name="feeding-feed" set={sets.feed} geometry={geo.box()} material={materials.feed} />
      {automatic && interior.silo ? <FeedSilo position={interior.silo} material={materials.silo} /> : null}
    </group>
  );
}

/** A galvanised bulk feed bin, ribbed, on braced legs with a ladder, beside the back of the shed. */
function FeedSilo({ position, material }: { position: [number, number]; material: THREE.Material }) {
  return (
    <group name="feeding-silo" position={[position[0], 0, position[1]]}>
      <mesh geometry={siloGeometry()} material={material} castShadow receiveShadow />
    </group>
  );
}

/* ------------------------------------------------------------------------------------------------ extras */

/** Hover brooders for the chicks, and outside the overhead water tank on its stand. */
export function SiteExtras({ layout, interior }: { layout: ShedLayout; interior: InteriorLayout }) {
  const materials = useMemo(
    () => ({
      hover: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.45, roughness: 0.4, side: THREE.DoubleSide }),
      tank: new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.2, roughness: 0.55 }),
    }),
    []
  );
  const items = useMemo(() => Object.values(materials), [materials]);
  useDisposal(items);
  const { halfWidth: hw, halfLength: hl } = layout;
  const tankX = hw + 1.6;
  const tankZ = -hl + 1.2;
  return (
    <group name="site-extras">
      {interior.brooders.length > 0 ? (
        <group name="birds-brooders">
          {interior.brooders.map(([x, z]) => (
            <mesh key={`${x}|${z}`} geometry={hoverBrooderGeometry()} position={[x, LITTER_TOP + 0.6, z]} material={materials.hover} castShadow />
          ))}
        </group>
      ) : null}
      <group name="site-tank" position={[tankX, 0, tankZ]}>
        <mesh geometry={waterTankGeometry()} material={materials.tank} castShadow receiveShadow />
      </group>
    </group>
  );
}
