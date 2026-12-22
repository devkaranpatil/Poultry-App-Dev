import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BirdType } from '@/types/farm';
import type { RenderQuality } from './shedLayout';

/** Paints every vertex of a geometry one colour, for merging pieces of different colours into one mesh. */
function painted(geometry: THREE.BufferGeometry, color: string, wing = 0): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const colors = new Float32Array(flat.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Marks the wing feathers, which the flock shader lifts and beats on their own.
  flat.setAttribute('aWing', new THREE.BufferAttribute(new Float32Array(flat.attributes.position.count).fill(wing), 1));
  return flat;
}

type BirdShape = { body: THREE.BufferGeometry; details: THREE.BufferGeometry };
const birdGeometry = new Map<string, BirdShape>();

/** Mesh detail of the hen at each quality: the more birds drawn, the fewer triangles each. */
const BIRD_DETAIL: Record<RenderQuality, number> = { high: 1, balanced: 0.75, lite: 0.5 };

/**
 * How each kind of bird differs from the plain hen the parts are drawn for: a broiler is broad and heavy-breasted with a
 * small comb; a cage or floor layer is slim with a big comb and a high tail; an improved desi bird is leaner still, longer
 * in the neck, with a long arched tail.
 */
interface Build {
  /** Body width, depth and length. */
  body: [number, number, number];
  breast: number;
  comb: number;
  /** Tail feathers: how long, and how upright. */
  tail: number;
  tailLift: number;
  sickles: boolean;
  shank: string;
}
const BUILD: Record<BirdType, Build> = {
  broiler: { body: [1.2, 1.1, 1.04], breast: 0.32, comb: 0.7, tail: 0.75, tailLift: 0, sickles: false, shank: '#e3a32c' },
  'layer-cage': { body: [0.92, 0.95, 1], breast: 0.08, comb: 1.45, tail: 1.15, tailLift: 0.25, sickles: false, shank: '#e6b04a' },
  'layer-floor': { body: [0.96, 0.97, 1], breast: 0.1, comb: 1.2, tail: 1.1, tailLift: 0.2, sickles: false, shank: '#dba23a' },
  desi: { body: [0.86, 0.9, 1.02], breast: 0.04, comb: 1.05, tail: 1.35, tailLift: 0.32, sickles: true, shank: '#8f8a5a' },
};

/** A sphere scaled to an ellipsoid with these radii, its segments scaled by the detail level. */
function ellipsoid(rx: number, ry: number, rz: number, detail: number, width = 12, height = 8): THREE.BufferGeometry {
  return new THREE.SphereGeometry(1, Math.max(5, Math.round(width * detail)), Math.max(4, Math.round(height * detail))).scale(rx, ry, rz);
}

/**
 * The hen's body: an egg-shaped ellipsoid, full at the breast, narrowing towards the rear, its back sweeping up
 * into the tail, and flat underneath.
 */
function henBody(detail: number, build: Build): THREE.BufferGeometry {
  const geometry = new THREE.SphereGeometry(1, Math.max(8, Math.round(20 * detail)), Math.max(6, Math.round(14 * detail)));
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i += 1) {
    let x = position.getX(i);
    let y = position.getY(i);
    const z = position.getZ(i);
    const rear = Math.max(-z, 0);
    y += 0.5 * rear * rear * (0.55 + 0.45 * y);
    x *= 1 - 0.28 * rear;
    // The breast: fuller to the front and below.
    const front = Math.max(z, 0) * Math.max(0.35 - y, 0);
    x *= 1 + build.breast * front;
    y -= build.breast * front * 0.5;
    if (y < -0.6) y = -0.6 + (y + 0.6) * 0.5;
    position.setXYZ(i, x * 0.105 * build.body[0], y * 0.09 * build.body[1], z * (z > 0 ? 0.14 : 0.15) * build.body[2]);
  }
  geometry.computeVertexNormals();
  return geometry.translate(0, 0.175, -0.01);
}

/**
 * A hen about 34 cm long facing +z, standing on y = 0, modelled on a commercial broiler: an egg-shaped body with
 * the back sweeping up into a fan of tail feathers, wings folded on the sides, feathered thighs, a tapering neck
 * and a head with a serrated single comb, wattles, earlobes, eyes and beak, and yellow shanks with four toes.
 *
 * The plumage parts (body, wings, tail, thighs, neck, head) are one mesh tinted per bird by its instance colour,
 * the wings and tail a shade darker so they read against the body; the comb, wattles, beak, eyes and legs keep their
 * own colours in a second mesh. Both meshes are posed by the 'flock' shader (sceneMaterials.ts), which finds the
 * legs, neck and tail by height and depth in this model space, so keep the proportions in step with it.
 */
export function chickenGeometry(quality: RenderQuality, bird: BirdType = 'broiler'): BirdShape {
  const key = `${quality}|${bird}`;
  const build = BUILD[bird];
  const cached = birdGeometry.get(key);
  if (cached) return cached;
  const d = BIRD_DETAIL[quality];
  const wing = '#e2dccf';
  const tailShade = '#ece7dd';
  const red = '#c8261e';
  const yellow = build.shank;
  const tail = [-2, -1, 0, 1, 2].map((k) =>
    painted(
      ellipsoid(0.01, 0.062 * build.tail, 0.034, d, 8, 6)
        .translate(0, 0.062 * (build.tail - 1), 0)
        .rotateX(-0.65 + build.tailLift - Math.abs(k) * 0.08)
        .rotateZ(k * 0.2)
        .translate(k * 0.015, 0.255 - Math.abs(k) * 0.01, -0.145),
      tailShade
    )
  );
  const body = mergeGeometries(
    [
      painted(henBody(d, build), '#ffffff'),
      // Hackles: the neck, tapering up to the head and leaning forward.
      painted(new THREE.CylinderGeometry(0.03, 0.05, 0.1, Math.max(6, Math.round(10 * d)), 1, true).rotateX(0.6).translate(0, 0.245, 0.095), '#f6f3ee'),
      painted(ellipsoid(0.036, 0.04, 0.047, d).translate(0, 0.29, 0.13), '#ffffff'),
      ...[-1, 1].map((side) => painted(ellipsoid(0.024, 0.06, 0.11, d).rotateX(-0.18).rotateZ(side * 0.16).translate(side * 0.092 * build.body[0], 0.188, -0.025), wing, 1)),
      ...[-1, 1].map((side) => painted(ellipsoid(0.034, 0.045, 0.045, d, 10, 6).translate(side * 0.045, 0.11, -0.005), '#f4f0e8')),
      ...tail,
      // The flight feathers showing under the folded wing, and on a desi bird two long arched sickle feathers.
      ...[-1, 1].flatMap((side) =>
        [0, 1, 2].map((k) => painted(ellipsoid(0.006, 0.014, 0.05, d, 6, 4).rotateX(-0.3 - k * 0.1).translate(side * (0.098 - k * 0.004) * build.body[0], 0.152 + k * 0.016, -0.085 - k * 0.012), '#cfc7b8', 1))
      ),
      ...(build.sickles
        ? [-1, 1].map((side) => {
            const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(side * 0.012, 0.25, -0.13), new THREE.Vector3(side * 0.025, 0.41, -0.2), new THREE.Vector3(side * 0.035, 0.3, -0.31));
            return painted(new THREE.TubeGeometry(curve, Math.max(4, Math.round(8 * d)), 0.009, 5, false), '#4a4038');
          })
        : []),
    ],
    false
  )!;
  const legs = [-1, 1].flatMap((side) => {
    const x = side * 0.042;
    const toes = [-0.45, 0, 0.45].map((angle) =>
      painted(new THREE.BoxGeometry(0.007, 0.005, 0.045).translate(0, 0.0025, 0.02).rotateY(angle).translate(x, 0, 0), yellow)
    );
    return [
      painted(new THREE.CylinderGeometry(0.008, 0.009, 0.085, 6).translate(x, 0.045, 0), yellow),
      ...toes,
      painted(new THREE.BoxGeometry(0.006, 0.005, 0.02).translate(x, 0.0025, -0.012), yellow),
    ];
  });
  const comb = [0, 1, 2, 3, 4].map((k) =>
    painted(new THREE.ConeGeometry(0.009, (0.022 + Math.sin((k / 4) * Math.PI) * 0.012) * build.comb, 5).translate(0, 0.338 + Math.sin((k / 4) * Math.PI) * 0.004, 0.102 + k * 0.014), red)
  );
  const details = mergeGeometries(
    [
      painted(ellipsoid(0.006, 0.014, 0.038, d, 8, 6).translate(0, 0.327, 0.13), red),
      ...comb,
      ...[-1, 1].map((side) => painted(ellipsoid(0.007, 0.02, 0.011, d, 8, 6).translate(side * 0.008, 0.252, 0.164), red)),
      ...[-1, 1].map((side) => painted(ellipsoid(0.004, 0.01, 0.008, d, 6, 4).translate(side * 0.034, 0.281, 0.121), red)),
      ...[-1, 1].map((side) => painted(new THREE.SphereGeometry(0.0065, 6, 4).translate(side * 0.029, 0.298, 0.152), '#1b1714')),
      painted(new THREE.ConeGeometry(0.012, 0.034, 6).rotateX(Math.PI / 2 + 0.3).translate(0, 0.281, 0.18), yellow),
      ...legs,
    ],
    false
  )!;
  const shape = { body, details };
  birdGeometry.set(key, shape);
  return shape;
}
