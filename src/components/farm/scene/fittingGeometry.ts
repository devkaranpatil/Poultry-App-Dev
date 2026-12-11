import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Shaped fittings for the shed, each turned on a lathe from the profile of the real thing and painted in its own
 * colours (vertex colours), so one instanced mesh draws every feeder or drinker of a kind. Sizes are in metres at
 * scale 1, standing on y = 0 (hanging fittings rest on the litter, as they are set for grown birds).
 *
 * Built once and shared; they are never disposed (a handful of small geometries for the life of the page).
 */

type Profile = Array<[number, number]>;

/** Paints every vertex one colour, dropping UVs, so pieces of different colours merge into one mesh. */
function paint(geometry: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute('uv');
  const c = new THREE.Color(color);
  const colors = new Float32Array(flat.attributes.position.count * 3);
  for (let i = 0; i < colors.length; i += 3) colors.set([c.r, c.g, c.b], i);
  flat.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return flat;
}

/** A lathe from (radius, height) points, painted one colour. */
function turned(profile: Profile, color: string, segments: number): THREE.BufferGeometry {
  const points = profile.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0001), y));
  return paint(new THREE.LatheGeometry(points, segments), color);
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false)!;
  for (const part of parts) part.dispose();
  merged.computeBoundingSphere();
  return merged;
}

const cache = new Map<string, THREE.BufferGeometry>();
const memo = (key: string, make: () => THREE.BufferGeometry) => {
  let geometry = cache.get(key);
  if (!geometry) {
    geometry = make();
    cache.set(key, geometry);
  }
  return geometry;
};

const RED = '#c8322a';
const ORANGE = '#e0672c';
const FEED = '#c9a35a';
const WATER = '#8fc3dc';
const STEEL = '#b9c0c6';
const GALV = '#c4cad0';
const ANGLE = '#7c8790';

/**
 * A hanging tube feeder (18 inch pan, as NABARD's broiler model uses): a red pan with a rolled lip and the feed
 * showing, the grill cone, an orange hopper tube with a lid, and the hanger loop.
 */
export function tubeFeederGeometry(): THREE.BufferGeometry {
  return memo('tubeFeeder', () =>
    merge([
      turned(
        [
          [0, 0],
          [0.2, 0],
          [0.215, 0.015],
          [0.225, 0.055],
          [0.232, 0.062],
          [0.222, 0.068],
          [0.205, 0.06],
          [0.19, 0.03],
          [0.12, 0.03],
        ],
        RED,
        28
      ),
      turned(
        [
          [0.19, 0.035],
          [0.12, 0.05],
        ],
        FEED,
        28
      ),
      turned(
        [
          [0.13, 0.03],
          [0.118, 0.1],
          [0.11, 0.11],
          [0.108, 0.46],
          [0.118, 0.465],
          [0.12, 0.49],
          [0.06, 0.505],
          [0, 0.51],
        ],
        ORANGE,
        24
      ),
      // The hanger: a ring over the lid.
      paint(new THREE.TorusGeometry(0.025, 0.004, 6, 16).translate(0, 0.54, 0), STEEL),
    ])
  );
}

/**
 * A bell drinker (Plasson type): a red tray with water standing in its rim, the bell dome over it, and the ballast
 * cap and valve stem on top.
 */
export function bellDrinkerGeometry(): THREE.BufferGeometry {
  return memo('bellDrinker', () =>
    merge([
      turned(
        [
          [0, 0.02],
          [0.17, 0.02],
          [0.2, 0.035],
          [0.205, 0.075],
          [0.195, 0.08],
          [0.185, 0.05],
          [0.15, 0.045],
        ],
        RED,
        28
      ),
      turned(
        [
          [0.185, 0.06],
          [0.15, 0.06],
        ],
        WATER,
        28
      ),
      turned(
        [
          [0.155, 0.045],
          [0.15, 0.09],
          [0.12, 0.19],
          [0.07, 0.25],
          [0.03, 0.27],
          [0, 0.272],
        ],
        RED,
        28
      ),
      turned(
        [
          [0.045, 0.265],
          [0.04, 0.3],
          [0, 0.305],
        ],
        '#e9e4da',
        16
      ),
      paint(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 6).translate(0, 0.34, 0), STEEL),
    ])
  );
}

/**
 * A pan feeder on an auger line: a shallow red pan with feed in it, the grey grill of eight spokes on a ring, and
 * the cone the drop tube feeds into.
 */
export function panFeederGeometry(): THREE.BufferGeometry {
  return memo('panFeeder', () => {
    const spokes = Array.from({ length: 8 }, (_, k) =>
      paint(
        new THREE.BoxGeometry(0.006, 0.012, 0.13)
          .translate(0, 0.075, 0.09)
          .rotateY((k / 8) * Math.PI * 2),
        '#8d969c'
      )
    );
    return merge([
      turned(
        [
          [0, 0],
          [0.16, 0],
          [0.18, 0.02],
          [0.185, 0.05],
          [0.175, 0.055],
          [0.165, 0.025],
          [0.04, 0.02],
        ],
        RED,
        28
      ),
      turned(
        [
          [0.168, 0.03],
          [0.05, 0.04],
        ],
        FEED,
        24
      ),
      turned(
        [
          [0.06, 0.02],
          [0.045, 0.09],
          [0.03, 0.12],
          [0.0, 0.125],
        ],
        '#8d969c',
        16
      ),
      paint(new THREE.TorusGeometry(0.16, 0.005, 4, 28).rotateX(Math.PI / 2).translate(0, 0.08, 0), '#8d969c'),
      ...spokes,
    ]);
  });
}

/**
 * A hover brooder: a galvanised canopy with a rolled rim, the gas burner under it glowing (a warm colour of its own)
 * and the chain it hangs from. Its rim is at y = 0; place it about 0.6 m over the litter.
 */
export function hoverBrooderGeometry(): THREE.BufferGeometry {
  return memo('hoverBrooder', () =>
    merge([
      turned(
        [
          [0.62, 0.0],
          [0.6, 0.02],
          [0.45, 0.12],
          [0.2, 0.28],
          [0.07, 0.33],
          [0, 0.335],
        ],
        GALV,
        32
      ),
      paint(new THREE.TorusGeometry(0.615, 0.012, 6, 40).rotateX(Math.PI / 2), GALV),
      turned(
        [
          [0, 0.17],
          [0.09, 0.17],
          [0.1, 0.2],
          [0, 0.21],
        ],
        '#ffb35c',
        16
      ),
      paint(new THREE.CylinderGeometry(0.004, 0.004, 1.2, 4).translate(0, 0.94, 0), STEEL),
    ])
  );
}

/**
 * A bulk feed silo: a galvanised corrugated bin (a rib every 40 cm) with a conical roof and lid, the hopper cone
 * below, four legs with braces, a ladder up one side and the auger boot at the bottom. About 5.3 m tall.
 */
export function siloGeometry(): THREE.BufferGeometry {
  return memo('silo', () => {
    const r = 0.95;
    const ribs = Array.from({ length: 7 }, (_, k) => paint(new THREE.TorusGeometry(r + 0.01, 0.018, 5, 40).rotateX(Math.PI / 2).translate(0, 1.95 + k * 0.4, 0), GALV));
    const corners = [0, 1, 2, 3].map((k) => (k * Math.PI) / 2 + Math.PI / 4);
    const legs = corners.map((a) => paint(new THREE.BoxGeometry(0.08, 2.0, 0.08).translate(Math.cos(a) * 0.8, 1.0, Math.sin(a) * 0.8), '#9ea6ad'));
    // A brace between each pair of neighbouring legs, 60 cm up.
    const side = 0.8 * Math.SQRT2;
    const braces = [0, 1, 2, 3].map((k) => {
      const a = (k * Math.PI) / 2;
      return paint(
        new THREE.BoxGeometry(side, 0.04, 0.04).rotateY(-a + Math.PI / 2).translate(Math.cos(a) * 0.57, 0.6, Math.sin(a) * 0.57),
        '#9ea6ad'
      );
    });
    const rungs = Array.from({ length: 12 }, (_, k) => paint(new THREE.BoxGeometry(0.34, 0.025, 0.025).translate(0, 1.9 + k * 0.28, r + 0.18), '#8b949b'));
    return merge([
      turned(
        [
          [0.12, 1.15],
          [r, 1.85],
          [r, 4.65],
          [0.2, 5.15],
          [0.2, 5.22],
          [0, 5.25],
        ],
        GALV,
        40
      ),
      ...ribs,
      ...legs,
      ...braces,
      paint(new THREE.BoxGeometry(0.03, 3.4, 0.03).translate(-0.16, 3.5, r + 0.18), '#8b949b'),
      paint(new THREE.BoxGeometry(0.03, 3.4, 0.03).translate(0.16, 3.5, r + 0.18), '#8b949b'),
      ...rungs,
      paint(new THREE.CylinderGeometry(0.14, 0.12, 0.3, 12).translate(0, 1.0, 0), '#8b949b'),
    ]);
  });
}

/**
 * The overhead water tank on its stand: a black roto-moulded tank with horizontal ribs and a domed lid (the common
 * 1,000 litre size), on a galvanised angle-iron stand with a platform and braces on every side.
 */
export function waterTankGeometry(): THREE.BufferGeometry {
  return memo('waterTank', () => {
    const ribs = Array.from({ length: 4 }, (_, k) => paint(new THREE.TorusGeometry(0.585, 0.02, 5, 32).rotateX(Math.PI / 2).translate(0, 2.68 + k * 0.22, 0), '#2a2a2a'));
    const legs = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => paint(new THREE.BoxGeometry(0.06, 2.4, 0.06).translate(sx * 0.6, 1.2, sz * 0.6), ANGLE)));
    const braces = [0.8, 1.6].flatMap((y) =>
      [0, 1, 2, 3].map((k) => {
        const a = (k * Math.PI) / 2;
        return paint(new THREE.BoxGeometry(1.2, 0.035, 0.035).rotateY(-a + Math.PI / 2).translate(Math.cos(a) * 0.6, y, Math.sin(a) * 0.6), ANGLE);
      })
    );
    return merge([
      turned(
        [
          [0, 2.5],
          [0.55, 2.5],
          [0.58, 2.56],
          [0.58, 3.45],
          [0.5, 3.55],
          [0.2, 3.62],
          [0.2, 3.66],
          [0, 3.68],
        ],
        '#262626',
        32
      ),
      ...ribs,
      paint(new THREE.BoxGeometry(1.3, 0.08, 1.3).translate(0, 2.45, 0), ANGLE),
      ...legs,
      ...braces,
    ]);
  });
}

/**
 * The feed hopper at the head of an auger line: a square galvanised hopper (a four-sided lathe turned 45 degrees)
 * with a lid, tapering to the auger boot. About 0.6 m tall, its boot at y = 0.
 */
export function hopperGeometry(): THREE.BufferGeometry {
  return memo('hopper', () =>
    merge([
      turned(
        [
          [0.06, 0],
          [0.38, 0.32],
          [0.38, 0.58],
          [0.4, 0.6],
          [0, 0.62],
        ],
        GALV,
        4
      ).rotateY(Math.PI / 4),
      paint(new THREE.CylinderGeometry(0.07, 0.07, 0.12, 10).translate(0, 0.02, 0), '#8b949b'),
      paint(new THREE.BoxGeometry(0.16, 0.14, 0.12).translate(0, 0.25, 0.3), '#3d6db5'),
    ])
  );
}
