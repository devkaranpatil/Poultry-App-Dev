import { useMemo, useRef, type ReactNode } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import type { ShedGroup } from '@/types/farm';
import type { LandFit, PlacedOnLand } from '@/types/land';
import { mainRow, plotInScene, spreadLabels } from './birdSpace';
import { InstanceSet } from './instanceSet';
import { InstancedPart } from './instancing';
import { LOW_WALL, PLINTH, PLINTH_APRON, buildShedLayout, type RenderQuality, type ShedLayout } from './shedLayout';
import { SHEET_LOOK } from './shedMaterials';
import { useDisposal } from './structureHelpers';

/** What the picture needs of a house; the size of its sheds comes with their places. */
export type LandHouse = Pick<ShedGroup, 'eavesHeight' | 'ridgeHeight' | 'roofType' | 'roofSheet' | 'housingSystem'> & { id: string; name: string };

const PLASTER = '#e4ddcf';
const OPEN_SIDE = '#8b9084';
const CONCRETE = '#b8b3a8';

function painted(geometry: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const { r, g, b } = new THREE.Color(color);
  const count = geometry.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) colors.set([r, g, b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** A whole shed as one shape, so all the sheds of a house are drawn at once. Lite leaves out the plinth and the low wall. */
function buildingShape(layout: ShedLayout, house: Pick<LandHouse, 'roofSheet' | 'housingSystem'>, quality: RenderQuality): THREE.BufferGeometry {
  const { halfWidth, halfLength, planes, profile, wallTop, roofZ } = layout;
  const closed = house.housingSystem === 'environment-controlled';
  const side = closed ? PLASTER : OPEN_SIDE;
  const pieces: THREE.BufferGeometry[] = [];

  if (quality !== 'lite') {
    pieces.push(painted(new THREE.BoxGeometry((halfWidth + PLINTH_APRON) * 2, PLINTH, (halfLength + PLINTH_APRON) * 2).translate(0, PLINTH / 2, 0), CONCRETE));
    if (!closed) pieces.push(painted(new THREE.BoxGeometry(halfWidth * 2 + 0.12, LOW_WALL, halfLength * 2 + 0.12).translate(0, LOW_WALL / 2, 0), PLASTER));
  }
  for (const [x, top] of [[-halfWidth, wallTop.left], [halfWidth, wallTop.right]]) {
    pieces.push(painted(new THREE.BoxGeometry(0.1, top, halfLength * 2).translate(x, top / 2, 0), side));
  }
  const outline = [[-halfWidth, 0], [halfWidth, 0], ...[...profile].reverse()].map(([x, y]) => new THREE.Vector2(x, y));
  const end = new THREE.Shape(outline);
  pieces.push(painted(new THREE.ShapeGeometry(end).translate(0, 0, halfLength), side));
  pieces.push(painted(new THREE.ShapeGeometry(end).rotateY(Math.PI).translate(0, 0, -halfLength), side));

  const thick = Math.max(SHEET_LOOK[house.roofSheet].thickness, 0.05);
  for (const { a, b } of planes) {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    pieces.push(
      painted(
        new THREE.BoxGeometry(Math.hypot(dx, dy), thick, roofZ.max - roofZ.min).rotateZ(Math.atan2(dy, dx)).translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + thick / 2, 0),
        SHEET_LOOK[house.roofSheet].color
      )
    );
  }
  const whole = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return whole;
}

export interface SceneLabel {
  id: string;
  at: [number, number, number];
  node: ReactNode;
  /** Takes taps; the rest let them through to the scene. */
  tappable?: boolean;
}

/**
 * Names over the scene that never lie on each other and stay inside the view. From far off, houses that stand side by side
 * are a few pixels apart: their names then move apart, each with a line to its own place.
 */
export function SpreadLabels({ labels, zIndexRange }: { labels: SceneLabel[]; zIndexRange: [number, number] }) {
  const group = useRef<THREE.Group>(null);
  const boxes = useRef(new Map<string, HTMLDivElement>());
  const last = useRef<{ key: string; spots: Map<string, [number, number]> }>({ key: '', spots: new Map() });

  // drei asks for each name on every frame; the places of all of them are worked out once, and only when something moved.
  const spots = (camera: THREE.Camera, view: { width: number; height: number }) => {
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const wanted = labels.map(({ id, at }) => {
      const point = new THREE.Vector3(...at);
      group.current?.localToWorld(point);
      const ahead = point.clone().sub(camera.position).dot(forward) > 0;
      point.project(camera);
      const box = boxes.current.get(id);
      return { id, ahead, x: ((point.x + 1) / 2) * view.width, y: ((1 - point.y) / 2) * view.height, width: box?.offsetWidth || 44, height: box?.offsetHeight || 44 };
    });
    const key = `${view.width}|${view.height}|${wanted.map((w) => `${w.id},${w.ahead},${w.x.toFixed(1)},${w.y.toFixed(1)},${w.width},${w.height}`).join('|')}`;
    if (key === last.current.key) return last.current.spots;
    // A name that would be wholly out of sight stays there; one cut by the edge of the view is brought in.
    const seen = wanted.filter((w) => w.ahead && Math.abs(w.x - view.width / 2) < (view.width + w.width) / 2 && Math.abs(w.y - view.height / 2) < (view.height + w.height) / 2);
    const moved = spreadLabels(seen, view);
    const found = new Map<string, [number, number]>(wanted.map((w) => [w.id, [w.x, w.y]]));
    seen.forEach((w, i) => found.set(w.id, [moved[i].x, moved[i].y]));
    for (const w of wanted) {
      const line = boxes.current.get(w.id)?.firstElementChild as HTMLElement | null | undefined;
      const [x, y] = found.get(w.id)!;
      if (!line) continue;
      line.style.width = `${Math.hypot(w.x - x, w.y - y)}px`;
      line.style.transform = `rotate(${Math.atan2(w.y - y, w.x - x)}rad)`;
    }
    last.current = { key, spots: found };
    return found;
  };

  return (
    <group ref={group}>
      {labels.map(({ id, at, node, tappable = false }) => (
        <Html
          key={id}
          center
          position={at}
          zIndexRange={zIndexRange}
          style={{ pointerEvents: tappable ? 'auto' : 'none' }}
          calculatePosition={(_, camera, view) => spots(camera, view).get(id) ?? [0, 0]}
        >
          <div
            className="relative w-max"
            data-label={id}
            ref={(box) => {
              if (box) boxes.current.set(id, box);
              else boxes.current.delete(id);
            }}
          >
            <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-0.5 origin-left bg-foreground" />
            {node}
          </div>
        </Html>
      ))}
    </group>
  );
}

function HouseSheds({ house, sheds, material, quality }: { house: LandHouse; sheds: PlacedOnLand[]; material: THREE.Material; quality: RenderQuality }) {
  const { eavesHeight, ridgeHeight, roofType, roofSheet, housingSystem } = house;
  const { lengthM, widthM } = sheds[0];
  const shape = useMemo(
    () => buildingShape(buildShedLayout({ length: lengthM, width: widthM, eavesHeight, ridgeHeight, roofType }), { roofSheet, housingSystem }, quality),
    [lengthM, widthM, eavesHeight, ridgeHeight, roofType, roofSheet, housingSystem, quality]
  );
  const items = useMemo(() => [shape], [shape]);
  useDisposal(items);
  const set = useMemo(() => sheds.reduce((all, shed) => all.add([shed.x, 0, shed.z], 1), new InstanceSet()), [sheds]);
  return <InstancedPart name={`land-sheds-${house.id}`} set={set} geometry={shape} material={material} castShadow={quality !== 'lite'} receiveShadow={quality !== 'lite'} />;
}

interface HouseNameProps {
  house: LandHouse;
  /** The house's number in the list, as on the plan from above. */
  number: number;
  /** "2 sheds", in the farmer's language: what drei's Html holds has no access to it. Null when none has a place. */
  sheds: string | null;
  open: boolean;
  /** Many houses: on a phone there is room for their numbers only. */
  crowded: boolean;
  onOpen?: () => void;
}

function HouseName({ house, number, sheds, open, crowded, onOpen }: HouseNameProps) {
  const label = (
    <span
      className={cn(
        'flex max-w-48 gap-1 whitespace-nowrap rounded-full border-2 px-2.5 py-1 text-label-13 font-semibold shadow-elevated',
        open ? 'border-card bg-primary text-primary-foreground' : 'border-primary bg-card text-foreground transition-transform group-hover/shed:scale-110 motion-reduce:transition-none'
      )}
    >
      <span>{number}</span>
      <span className={cn('truncate', crowded && 'hidden sm:inline')}>{house.name}</span>
      {crowded || !sheds ? null : <span className="shrink-0">· {sheds}</span>}
    </span>
  );
  if (!onOpen) return <div aria-hidden="true">{label}</div>;
  return (
    // As with the names in OtherSheds: the list under the plan opens the same houses by keyboard.
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      title={house.name}
      data-testid={`land-house-${house.id}`}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className="group/shed flex min-h-11 min-w-11 items-center justify-center"
    >
      {label}
    </button>
  );
}

interface LandShedsProps {
  fit: LandFit;
  /** In the order of LandPlan's: the number of a house is the same in both. */
  houses: LandHouse[];
  openHouseId: string;
  quality: RenderQuality;
  /** Opens a house; without it only the open house has its name, as there is nothing to tap. */
  onOpenHouse?: (id: string) => void;
}

/** Every shed that has a place on the land, as light buildings; the open house's first shed is drawn in full by the scene. */
export function LandSheds({ fit, houses, openHouseId, quality, onOpenHouse }: LandShedsProps) {
  const { t } = useI18n();
  const place = useMemo(() => plotInScene(fit, openHouseId), [fit, openHouseId]);
  const rows = useMemo(
    () => houses.map((house, i) => ({ house, number: i + 1, open: house.id === openHouseId, sheds: fit.placed.filter((shed) => shed.houseId === house.id) })),
    [fit, houses, openHouseId]
  );
  const material = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide }), []);
  const items = useMemo(() => [material], [material]);
  useDisposal(items);

  const labels = rows.flatMap(({ house, number, open, sheds }): SceneLabel[] => {
    const row = mainRow(sheds);
    const openHouse = open || !onOpenHouse ? undefined : () => onOpenHouse(house.id);
    if (!open && (!row || !openHouse)) return [];
    // An open house with no place on the land still stands in the middle of the scene.
    const [x, z] = row ? [(row.x0 + row.x1) / 2, (row.z0 + row.z1) / 2] : [-place.x, -place.z];
    const words = sheds.length === 0 ? null : sheds.length === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: sheds.length });
    return [
      {
        id: house.id,
        at: [x, house.ridgeHeight + 1.5, z],
        tappable: Boolean(openHouse),
        node: <HouseName house={house} number={number} sheds={words} open={open} crowded={houses.length > 4} onOpen={openHouse} />,
      },
    ];
  });
  return (
    <group name="land-sheds" position={[place.x, 0, place.z]}>
      {rows.map(({ house, open, sheds }) => {
        const drawn = open ? sheds.filter((shed) => shed.index !== 0) : sheds;
        return drawn.length > 0 ? <HouseSheds key={house.id} house={house} sheds={drawn} material={material} quality={quality} /> : null;
      })}
      <SpreadLabels labels={labels} zIndexRange={[14, 0]} />
    </group>
  );
}
