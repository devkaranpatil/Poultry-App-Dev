import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import type { LandFit } from '@/types/land';
import { plotInScene, plotParts, type Ground } from './birdSpace';
import { InstanceSet } from './instanceSet';
import { InstancedPart } from './instancing';
import { geo } from './sceneGeometry';
import type { RenderQuality } from './shedLayout';
import { useDisposal } from './structureHelpers';

const EDGE = '#fff6dc';
const STRIP = '#e8dcb4';
const RESERVED = '#7d9a5b';
const FURROW = '#4d6b35';
/** The most dashes along one side and the most furrows, so a plot of 500 acres costs no more than a small one. */
const MARKS: Record<RenderQuality, number> = { high: 60, balanced: 40, lite: 16 };

/** Words that lie on the picture. Screen readers get the picture as one image, and the plan beside it says the same. */
function GroundLabel({ position, children }: { position: [number, number, number]; children: string }) {
  return (
    <Html center position={position} zIndexRange={[12, 0]} style={{ pointerEvents: 'none' }}>
      <GroundWords>{children}</GroundWords>
    </Html>
  );
}

/** The metre labels and names of the ground, each at its place from the plot's middle. */
export function groundSpots(fit: LandFit, t: (key: string, vars?: Record<string, string | number>) => string): Array<{ id: string; at: [number, number, number]; words: string }> {
  const parts = plotParts(fit);
  if (!parts) return [];
  const { plot, inner, reserved } = parts;
  const metres = (value: number) => t(fit.plot.assumedSquare ? 'land.view.aboutMetres' : 'land.view.metres', { n: formatNumber(value) });
  const middle = (g: Ground): [number, number] => [(g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2];
  const spots: Array<{ id: string; at: [number, number, number]; words: string }> = [
    { id: 'land-width', at: [middle(plot)[0], 0.2, plot.z1], words: metres(fit.plot.widthM) },
    { id: 'land-length', at: [plot.x1, 0.2, middle(plot)[1]], words: metres(fit.plot.lengthM) },
  ];
  if (inner && fit.edgeM > 0) spots.push({ id: 'land-edge', at: [plot.x0 + fit.edgeM / 2, 0.2, inner.z0 + (inner.z1 - inner.z0) * 0.8], words: t('land.view.keptFree', { n: formatNumber(fit.edgeM) }) });
  if (reserved) spots.push({ id: 'land-reserved', at: [middle(reserved)[0], 0.2, reserved.z0 + (reserved.z1 - reserved.z0) * 0.25], words: t('land.view.reserved') });
  return spots;
}

/** Words that lie on the picture, outside the shared layer of names. */
export const GroundWords = ({ children }: { children: string }) => (
  <span aria-hidden="true" className="block whitespace-nowrap rounded-md bg-card/85 px-2 py-0.5 text-label-12 font-medium text-foreground">
    {children}
  </span>
);

/** The plot under the farm: its edge, the strip kept free inside it, and the ground kept for other uses. */
export function LandGround({ fit, openHouseId, quality, labels = true }: { fit: LandFit; openHouseId: string; quality: RenderQuality; labels?: boolean }) {
  const { t } = useI18n();
  const parts = useMemo(() => plotParts(fit), [fit]);
  const place = useMemo(() => plotInScene(fit, openHouseId), [fit, openHouseId]);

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
    if (reserved) lay(fill, reserved, -0.03, 0.02, RESERVED);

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
    if (reserved) {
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
  }, [parts, fit.edgeM, quality]);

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
  return (
    <group name="land-ground" position={[place.x, 0, place.z]}>
      <InstancedPart name="land-fill" set={built.fill} geometry={geo.box()} material={materials.fill} receiveShadow={quality !== 'lite'} />
      <InstancedPart name="land-marks" set={built.marks} geometry={geo.box()} material={materials.marks} receiveShadow={quality !== 'lite'} />
      {labels
        ? groundSpots(fit, t).map(({ id, at, words }) => (
            <GroundLabel key={id} position={at}>
              {words}
            </GroundLabel>
          ))
        : null}
    </group>
  );
}
