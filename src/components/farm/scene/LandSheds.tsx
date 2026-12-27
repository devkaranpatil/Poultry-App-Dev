import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import type { ShedGroup } from '@/types/farm';
import type { LandFit, PlacedOnLand } from '@/types/land';
import { mainRow, plotInScene, spreadLabels } from './birdSpace';
import { insetsAt, type Insets } from './landView';
import { InstanceSet } from './instanceSet';
import { InstancedPart } from './instancing';
import { LOW_WALL, PLINTH, PLINTH_APRON, buildShedLayout, type RenderQuality, type ShedLayout } from './shedLayout';
import { SHEET_LOOK } from './shedMaterials';
import { useDisposal } from './structureHelpers';

/** What the picture needs of a house; the size of its sheds comes with their places. */
/** `named: false`: the name is only "House 2", which the number beside it would say a second time. */
export type LandHouse = Pick<ShedGroup, 'eavesHeight' | 'ridgeHeight' | 'roofType' | 'roofSheet' | 'housingSystem'> & { id: string; name: string; named?: boolean };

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

interface Size {
  width: number;
  height: number;
}
/** Until the browser has measured a name, it counts as the smallest thing a finger can tap. */
const UNMEASURED: Size = { width: 44, height: 44 };

/** A name with the line back to its place. The browser tells its size when that changes: reading it on every frame would lay out the page each time. */
function LabelBox({ id, sizes, lines, onSize, children }: { id: string; sizes: Map<string, Size>; lines: Map<string, HTMLElement>; onSize: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const watch = new ResizeObserver(([{ contentRect }]) => {
      sizes.set(id, { width: contentRect.width || UNMEASURED.width, height: contentRect.height || UNMEASURED.height });
      onSize();
    });
    watch.observe(box.current!);
    lines.set(id, line.current!);
    return () => {
      watch.disconnect();
      sizes.delete(id);
      lines.delete(id);
    };
  }, [id, sizes, lines, onSize]);
  return (
    <div ref={box} className="relative w-max" data-label={id}>
      <span ref={line} aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 -z-10 h-0.5 origin-left bg-foreground" />
      {children}
    </div>
  );
}

/**
 * Names over the scene that never lie on each other and stay inside the view. From far off, houses that stand side by side
 * are a few pixels apart: their names then move apart, each with a line to its own place.
 */
export function SpreadLabels({ labels, zIndexRange, clear }: { labels: SceneLabel[]; zIndexRange: [number, number]; clear?: Insets }) {
  const group = useRef<THREE.Group>(null);
  const invalidate = useThree((state) => state.invalidate);
  const [sizes] = useState(() => new Map<string, Size>());
  const [lines] = useState(() => new Map<string, HTMLElement>());
  const placed = useRef<{ key: string; spots: Map<string, [number, number]> }>({ key: '', spots: new Map() });
  // On a phone that draws only when asked, a new size is a reason to draw.
  const onSize = useCallback(() => invalidate(), [invalidate]);

  const place = (camera: THREE.Camera, view: Size) => {
    camera.updateMatrixWorld();
    group.current?.updateWorldMatrix(true, false);
    const forward = camera.getWorldDirection(new THREE.Vector3());
    const point = new THREE.Vector3();
    const wanted = labels.map(({ id, at }) => {
      point.set(...at);
      group.current?.localToWorld(point);
      const ahead = (point.x - camera.position.x) * forward.x + (point.y - camera.position.y) * forward.y + (point.z - camera.position.z) * forward.z > 0;
      point.project(camera);
      return { id, ahead, x: ((point.x + 1) / 2) * view.width, y: ((1 - point.y) / 2) * view.height, ...(sizes.get(id) ?? UNMEASURED) };
    });
    const covered = insetsAt(clear, view.height, view.width);
    const [top, bottom, left] = [(covered?.top ?? 0) * view.height, (covered?.bottom ?? 0) * view.height, (covered?.left ?? 0) * view.width];
    const key = `${view.width}|${view.height}|${top}|${bottom}|${left}|${lines.size}|${wanted.map((w) => `${w.id},${w.ahead},${w.x.toFixed(1)},${w.y.toFixed(1)},${w.width},${w.height}`).join('|')}`;
    if (key === placed.current.key) return;
    // A name that would be wholly out of sight stays there; one cut by the edge of the view is brought in.
    const seen = wanted.filter((w) => w.ahead && Math.abs(w.x - view.width / 2) < (view.width + w.width) / 2 && Math.abs(w.y - view.height / 2) < (view.height + w.height) / 2);
    // Inside the part of the view that nothing else covers.
    const moved = spreadLabels(seen.map((w) => ({ ...w, x: w.x - left, y: w.y - top })), { width: view.width - left, height: view.height - top - bottom }).map((spot) => ({ x: spot.x + left, y: spot.y + top }));
    const spots = new Map<string, [number, number]>(wanted.map((w) => [w.id, [w.x, w.y]]));
    seen.forEach((w, i) => spots.set(w.id, [moved[i].x, moved[i].y]));
    for (const w of wanted) {
      const line = lines.get(w.id);
      const [x, y] = spots.get(w.id)!;
      if (!line) continue;
      line.style.width = `${Math.hypot(w.x - x, w.y - y)}px`;
      line.style.transform = `rotate(${Math.atan2(w.y - y, w.x - x)}rad)`;
    }
    placed.current = { key, spots };
  };

  // Once a frame for all names: after the camera has moved (drei moves it at -1), before drei asks for each name's place (at 0).
  useFrame(({ camera, size }) => place(camera, size), -0.5);

  return (
    <group ref={group}>
      {labels.map(({ id, at, node, tappable = false }) => (
        <Html
          key={id}
          center
          position={at}
          zIndexRange={zIndexRange}
          style={{ pointerEvents: tappable ? 'auto' : 'none' }}
          calculatePosition={(_, camera, view) => {
            // A new name is asked for before the first frame.
            if (!placed.current.spots.has(id)) place(camera, view);
            return placed.current.spots.get(id) ?? [0, 0];
          }}
        >
          <LabelBox id={id} sizes={sizes} lines={lines} onSize={onSize}>
            {node}
          </LabelBox>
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
      <span className={cn(house.named === false && (crowded ? 'sm:hidden' : 'hidden'))}>{number}</span>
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

/**
 * A name for each house with a place on the land, at the middle of its longest row, and for the open house wherever it
 * is. In metres from the plot's middle; `place` is where that middle lies in the scene.
 */
export function houseSpots(
  fit: LandFit,
  houses: LandHouse[],
  openHouseId: string,
  place: { x: number; z: number },
  t: (key: string, vars?: Record<string, string | number>) => string,
  onOpenHouse?: (id: string) => void
): SceneLabel[] {
  return houses.flatMap((house, i): SceneLabel[] => {
    const open = house.id === openHouseId;
    const sheds = fit.placed.filter((shed) => shed.houseId === house.id);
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
        node: <HouseName house={house} number={i + 1} sheds={words} open={open} crowded={houses.length > 4} onOpen={openHouse} />,
      },
    ];
  });
}

interface LandShedsProps {
  fit: LandFit;
  /** In the order of LandPlan's: the number of a house is the same in both. */
  houses: LandHouse[];
  openHouseId: string;
  quality: RenderQuality;
  /** Opens a house; without it only the open house has its name, as there is nothing to tap. */
  onOpenHouse?: (id: string) => void;
  /** Off where the view shows the names together with others (SceneNames). */
  names?: boolean;
}

/** Every shed that has a place on the land, as light buildings; the open house's first shed is drawn in full by the scene. */
export function LandSheds({ fit, houses, openHouseId, quality, onOpenHouse, names = true }: LandShedsProps) {
  const { t } = useI18n();
  const place = useMemo(() => plotInScene(fit, openHouseId), [fit, openHouseId]);
  const rows = useMemo(
    () => houses.map((house) => ({ house, open: house.id === openHouseId, sheds: fit.placed.filter((shed) => shed.houseId === house.id) })),
    [fit, houses, openHouseId]
  );
  const material = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide }), []);
  const items = useMemo(() => [material], [material]);
  useDisposal(items);

  return (
    <group name="land-sheds" position={[place.x, 0, place.z]}>
      {rows.map(({ house, open, sheds }) => {
        const drawn = open ? sheds.filter((shed) => shed.index !== 0) : sheds;
        return drawn.length > 0 ? <HouseSheds key={house.id} house={house} sheds={drawn} material={material} quality={quality} /> : null;
      })}
      {names ? <SpreadLabels labels={houseSpots(fit, houses, openHouseId, place, t, onOpenHouse)} zIndexRange={[14, 0]} /> : null}
    </group>
  );
}
