import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useI18n } from '@/context/I18nContext';
import type { ShedGroup } from '@/types/farm';
import type { LandFit, PlacedOnLand } from '@/types/land';
import { pinLabels, plotInScene, spreadLabels, type Ground, type Pinned } from './birdSpace';
import { houseSpots } from './houseSpots';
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
  /** How far above its place the name stands, in pixels. */
  lift?: number;
  /** A number that stays on this ground, its house's, in the same metres as `at`. */
  pin?: Ground;
}

interface Size {
  width: number;
  height: number;
}
/** A number on a house is drawn about this wide; what takes its tap is larger. */
const NUMBER = 28;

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
    const wanted = labels.map(({ id, at, lift = 0, pin }) => {
      // The house's ground at the height of its roof, as seen: the box round its four corners, made on every frame.
      let area: Pinned | null = null;
      if (pin) {
        area = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
        for (let i = 0; i < 4; i += 1) {
          point.set(i < 2 ? pin.x0 : pin.x1, at[1], i % 2 ? pin.z1 : pin.z0);
          group.current?.localToWorld(point).project(camera);
          const [x, y] = [((point.x + 1) / 2) * view.width, ((1 - point.y) / 2) * view.height];
          [area.x0, area.x1, area.y0, area.y1] = [Math.min(area.x0, x), Math.max(area.x1, x), Math.min(area.y0, y), Math.max(area.y1, y)];
        }
      }
      point.set(...at);
      group.current?.localToWorld(point);
      const ahead = (point.x - camera.position.x) * forward.x + (point.y - camera.position.y) * forward.y + (point.z - camera.position.z) * forward.z > 0;
      point.project(camera);
      const [x, y] = [((point.x + 1) / 2) * view.width, ((1 - point.y) / 2) * view.height];
      // A lifted name stands above its place, with its line down to it.
      return { id, ahead, area, anchor: [x, y], x, y: y - lift, ...(sizes.get(id) ?? UNMEASURED) };
    });
    const covered = insetsAt(clear, view.height, view.width);
    const [top, bottom, left] = [(covered?.top ?? 0) * view.height, (covered?.bottom ?? 0) * view.height, (covered?.left ?? 0) * view.width];
    const corner = clear?.corner;
    const key = `${view.width}|${view.height}|${top}|${bottom}|${left}|${corner?.width}|${corner?.height}|${lines.size}|${wanted.map((w) => `${w.id},${w.ahead},${w.x.toFixed(1)},${w.y.toFixed(1)},${w.width},${w.height},${w.area ? `${w.area.x0.toFixed(1)},${w.area.y0.toFixed(1)},${w.area.x1.toFixed(1)},${w.area.y1.toFixed(1)}` : ''}`).join('|')}`;
    if (key === placed.current.key) return;
    // A name that would be wholly out of sight stays there; one cut by the edge of the view is brought in.
    const pinned = wanted.filter((w) => w.ahead && w.area);
    const nailed = pinLabels(pinned.map((w) => w.area!));
    const seen = wanted.filter((w) => w.ahead && !w.area && Math.abs(w.x - view.width / 2) < (view.width + w.width) / 2 && Math.abs(w.y - view.height / 2) < (view.height + w.height) / 2);
    // Inside the part of the view that nothing else covers.
    const moved = spreadLabels(seen.map((w) => ({ ...w, x: w.x - left, y: w.y - top })), { width: view.width - left, height: view.height - top - bottom }, [
      ...nailed.map((at) => ({ x: at.x - left, y: at.y - top, width: NUMBER, height: NUMBER })),
      ...(corner ? [{ x: view.width - corner.width / 2 - left, y: corner.height / 2 - top, ...corner }] : []),
    ]).map((spot) => ({ x: spot.x + left, y: spot.y + top }));
    const spots = new Map<string, [number, number]>(wanted.map((w) => [w.id, [w.x, w.y]]));
    seen.forEach((w, i) => spots.set(w.id, [moved[i].x, moved[i].y]));
    pinned.forEach((w, i) => spots.set(w.id, [nailed[i].x, nailed[i].y]));
    for (const w of wanted) {
      const line = lines.get(w.id);
      const [x, y] = spots.get(w.id)!;
      if (!line) continue;
      // A number on its house needs no line.
      const [toX, toY] = w.area ? [x, y] : w.anchor;
      line.style.width = `${Math.hypot(toX - x, toY - y)}px`;
      line.style.transform = `rotate(${Math.atan2(toY - y, toX - x)}rad)`;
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
