import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useI18n } from '@/context/I18nContext';
import { pieceGround, pieceSpots, type LandPieces, type Piece } from '@/lib/landPieces';
import type { LandFit } from '@/types/land';
import { plotInScene, plotParts, type Ground } from './birdSpace';
import { groundSpots } from './groundSpots';
import { InstanceSet } from './instanceSet';
import { InstancedPart } from './instancing';
import { SpreadLabels } from './LandSheds';
import { LandUses } from './LandUses';
import { geo } from './sceneGeometry';
import type { RenderQuality } from './shedLayout';
import { useDisposal } from './structureHelpers';

const EDGE = '#fff6dc';
const STRIP = '#e8dcb4';
const RESERVED = '#7d9a5b';
const FURROW = '#4d6b35';
/** Ground kept but not yet decided, where other uses are drawn: bare and hatched, so it is not taken for a crop. */
const BARE = '#c9c4b6';
const HATCH = '#6c6e68';
/** Leased ground is striped and bought ground dotted, so they are known apart by more than their colours. */
const PART_LOOK = { lease: { tint: '#e3a82b', mark: '#8a5a00' }, buy: { tint: '#3f7fc4', mark: '#12477f' } };
/** The most dashes along one side and the most furrows, so a plot of 500 acres costs no more than a small one. */
const MARKS: Record<RenderQuality, number> = { high: 60, balanced: 40, lite: 16 };
/** A picture narrower than this (px) is a phone's, as in SceneNames. */
const NARROW = 500;

/** Words that lie on the picture. Screen readers get the picture as one image, and the plan beside it says the same. */
function GroundLabel({ position, children }: { position: [number, number, number]; children: string }) {
  return (
    <Html center position={position} zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
      <GroundWords>{children}</GroundWords>
    </Html>
  );
}

/** Words that lie on the picture, outside the shared layer of names. */
export const GroundWords = ({ children }: { children: string }) => (
  <span aria-hidden="true" className="block whitespace-nowrap rounded-md bg-card/85 px-2 py-0.5 text-label-12 font-medium text-foreground">
    {children}
  </span>
);

/** The tint, outline and pattern of the leased and bought bands. Leased: short slanting strokes, a broken outline. Bought: dots, a whole outline. */
function marked(parts: Piece[], line: number, most: number) {
  const fill = new InstanceSet();
  const marks = new InstanceSet();
  for (const piece of parts) {
    const { tint, mark } = PART_LOOK[piece.kind === 'buy' ? 'buy' : 'lease'];
    const lease = piece.kind !== 'buy';
    const g = pieceGround(piece);
    fill.add([piece.x, -0.005, piece.z], [piece.widthM, 0.01, piece.lengthM], tint);
    const wide = Math.min(line, piece.widthM / 4, piece.lengthM / 4);
    const edge = (x: number, z: number, long: number, alongX: boolean) => {
      const count = lease ? Math.max(1, Math.min(most, Math.round(long / (wide * 6)))) : 1;
      for (let i = 0; i < count; i += 1) {
        const at = (long * (i + 0.5)) / count - long / 2;
        const drawn = (long / count) * (lease ? 0.6 : 1);
        marks.add([alongX ? x + at : x, 0.03, alongX ? z : z + at], alongX ? [drawn, 0.06, wide] : [wide, 0.06, drawn], mark);
      }
    };
    for (const z of [g.z0 + wide / 2, g.z1 - wide / 2]) edge(piece.x, z, piece.widthM, true);
    for (const x of [g.x0 + wide / 2, g.x1 - wide / 2]) edge(x, piece.z, piece.lengthM, false);
    const apart = Math.max(3, Math.sqrt(piece.areaSqm / most));
    const across = Math.max(1, Math.floor(piece.widthM / apart));
    const down = Math.max(1, Math.min(Math.ceil(most / across), Math.floor(piece.lengthM / apart)));
    const [dx, dz] = [piece.widthM / across, piece.lengthM / down];
    const size = Math.min(dx, dz);
    for (let i = 0; i < across; i += 1) {
      for (let j = 0; j < down; j += 1) {
        const at: [number, number, number] = [g.x0 + dx * (i + 0.5), 0.01, g.z0 + dz * (j + 0.5)];
        if (lease) marks.add(at, [size * 0.12, 0.02, size * 0.6], mark, Math.PI / 4);
        else marks.add(at, [size * 0.25, 0.02, size * 0.25], mark);
      }
    }
  }
  return { fill, marks };
}

/** A bare slab with slanting stripes, each cut to stay inside it. */
function hatched(ground: Ground | null, most: number) {
  const set = new InstanceSet();
  if (!ground) return set;
  const { x0, x1, z0, z1 } = ground;
  const [w, l] = [x1 - x0, z1 - z0];
  set.add([(x0 + x1) / 2, -0.015, (z0 + z1) / 2], [w, 0.02, l], BARE);
  const apart = Math.max(Math.min(3, Math.min(w, l) / 2), (w + l) / most);
  const wide = apart * 0.25;
  // Each stripe runs where x + z is the same.
  for (let at = x0 + z0 + apart / 2; at < x1 + z1; at += apart) {
    const [from, to] = [Math.max(x0, at - z1), Math.min(x1, at - z0)];
    const long = (to - from) * Math.SQRT2 - wide;
    if (long > 0) set.add([(from + to) / 2, 0.005, at - (from + to) / 2], [long, 0.02, wide], HATCH, Math.PI / 4);
  }
  return set;
}

/**
 * The plot under the farm: its edge, the strip kept free inside it, and the ground kept for other uses. With `pieces`
 * also what that ground is used for, and which ground is leased or bought.
 */
export function LandGround({ fit, openHouseId, quality, labels = true, pieces, cropName }: { fit: LandFit; openHouseId: string; quality: RenderQuality; labels?: boolean; pieces?: LandPieces; cropName?: (id: string) => string }) {
  const { t } = useI18n();
  // As house names are on a phone: all the land then has no room for the metres of its sides.
  const narrow = useThree((state) => state.size.width < NARROW);
  const parts = useMemo(() => plotParts(fit), [fit]);
  const place = useMemo(() => plotInScene(fit, openHouseId), [fit, openHouseId]);

  const uses = pieces && pieces.uses.length > 0 ? pieces.uses : null;
  const undecided = useMemo(() => hatched(uses && pieces!.undecided ? pieceGround(pieces!.undecided) : null, MARKS[quality]), [uses, pieces, quality]);

  const built = useMemo(() => {
    const fill = new InstanceSet();
    const marks = new InstanceSet();
    if (!parts) return { fill, marks };
    const { plot, inner, reserved, strip } = parts;
    const [lengthM, widthM] = [plot.z1 - plot.z0, plot.x1 - plot.x0];
    // Lines grow with the plot, so its edge can still be seen when the whole of it is in view; on very large land faster,
    // as a phone shows all of it in some 200 pixels.
    const side = Math.max(lengthM, widthM);
    const line = Math.max(0.2, side / (side > 600 ? 160 : 350));
    const lay = (set: InstanceSet, g: Ground, y: number, high: number, color: string) =>
      set.add([(g.x0 + g.x1) / 2, y + high / 2, (g.z0 + g.z1) / 2], [g.x1 - g.x0, high, g.z1 - g.z0], color);

    for (const piece of strip) lay(fill, piece, -0.03, 0.02, STRIP);
    // With uses given, they and the hatched rest say what the kept ground is.
    if (reserved && !uses) lay(fill, reserved, -0.03, 0.02, RESERVED);

    lay(marks, { ...plot, x1: plot.x0 + line }, -0.02, 0.1, EDGE);
    lay(marks, { ...plot, x0: plot.x1 - line }, -0.02, 0.1, EDGE);
    lay(marks, { x0: plot.x0 + line, x1: plot.x1 - line, z0: plot.z0, z1: plot.z0 + line }, -0.02, 0.1, EDGE);
    lay(marks, { x0: plot.x0 + line, x1: plot.x1 - line, z0: plot.z1 - line, z1: plot.z1 }, -0.02, 0.1, EDGE);

    if (inner && fit.edgeM > 0) {
      // Dashes, so the inner line is not taken for the plot's edge.
      const dashes = (from: number, to: number, put: (a: number, b: number) => Ground) => {
        const count = Math.max(1, Math.min(MARKS[quality], Math.round((to - from) / 3)));
        const step = (to - from) / count;
        for (let i = 0; i < count; i += 1) lay(marks, put(from + step * (i + 0.2), from + step * (i + 0.8)), -0.02, 0.05, EDGE);
      };
      const thin = line * 0.6;
      for (const x of [inner.x0, inner.x1]) dashes(inner.z0, inner.z1, (z0, z1) => ({ x0: x - thin / 2, x1: x + thin / 2, z0, z1 }));
      for (const z of [inner.z0, inner.z1]) dashes(inner.x0, inner.x1, (x0, x1) => ({ x0, x1, z0: z - thin / 2, z1: z + thin / 2 }));
    }
    if (reserved && !uses) {
      // Furrows, so the ground kept for other uses is known by more than its colour.
      const [x0, x1] = [reserved.x0 + line, reserved.x1 - line];
      const [z0, z1] = [reserved.z0 + line, reserved.z1 - line];
      const across = x1 - x0 > z1 - z0;
      const deep = across ? z1 - z0 : x1 - x0;
      if (x1 > x0 && z1 > z0) {
        const count = Math.max(1, Math.min(MARKS[quality], Math.round(deep / 1.5)));
        const step = deep / count;
        for (let i = 0; i < count; i += 1) {
          const at = (across ? z0 : x0) + step * (i + 0.3);
          lay(marks, across ? { x0, x1, z0: at, z1: at + step * 0.4 } : { x0: at, x1: at + step * 0.4, z0, z1 }, -0.02, 0.06, FURROW);
        }
      }
    }
    return { fill, marks };
  }, [parts, uses, fit.edgeM, quality]);

  const bands = useMemo(() => {
    const side = Math.max(fit.plot.lengthM, fit.plot.widthM);
    return marked(pieces?.parts ?? [], Math.max(0.3, side / (side > 600 ? 160 : 300)), MARKS[quality] * 3);
  }, [pieces, fit.plot, quality]);

  const materials = useMemo(
    () => ({
      // Pulled towards the camera, so far away it does not flicker through the soil just under it.
      fill: new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
      marks: new THREE.MeshStandardMaterial({ roughness: 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }),
    }),
    []
  );
  const items = useMemo(() => Object.values(materials), [materials]);
  useDisposal(items);

  if (!parts) return null;
  // The pieces say what their ground is, so the one name for all the kept ground would only lie on theirs.
  const named = labels && pieces ? pieceSpots(pieces, t, cropName) : [];
  const ground = labels && !(narrow && named.length > 0) ? groundSpots(fit, t).filter((spot) => !uses || spot.id !== 'land-reserved') : [];
  return (
    <group name="land-ground" position={[place.x, 0, place.z]}>
      <InstancedPart name="land-fill" set={built.fill} geometry={geo.box()} material={materials.fill} receiveShadow={quality !== 'lite'} />
      <InstancedPart name="land-marks" set={built.marks} geometry={geo.box()} material={materials.marks} receiveShadow={quality !== 'lite'} />
      <InstancedPart name="land-part-fill" set={bands.fill} geometry={geo.box()} material={materials.fill} />
      <InstancedPart name="land-part-marks" set={bands.marks} geometry={geo.box()} material={materials.marks} />
      {pieces && uses ? <LandUses pieces={pieces} quality={quality} /> : null}
      <InstancedPart name="land-undecided" set={undecided} geometry={geo.box()} material={materials.marks} />
      {named.length > 0 ? (
        // Many names on small ground: placed together so that none lies on another, the largest piece's first.
        <SpreadLabels labels={[...named, ...ground].map(({ id, at, words }) => ({ id, at, node: <GroundWords>{words}</GroundWords> }))} zIndexRange={[12, 0]} />
      ) : (
        ground.map(({ id, at, words }) => (
          <GroundLabel key={id} position={at}>
            {words}
          </GroundLabel>
        ))
      )}
    </group>
  );
}
