import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import type { ShedGroup } from '@/types/farm';
import type { LandFit, PlacedOnLand } from '@/types/land';
import { plotInScene } from './birdSpace';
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

interface HouseShedsProps {
  house: LandHouse;
  /** The sheds to draw: all of the house's, less the open one in the middle of the scene. */
  sheds: PlacedOnLand[];
  /** All of its sheds that have a place. */
  count: number;
  open: boolean;
  /** The house's number in the list, as on the plan from above. */
  number: number;
  /** Many houses: on a phone their names would lie over each other, so there only the numbers show. */
  crowded: boolean;
  /** Names of houses side by side stand at different heights. */
  lift: number;
  material: THREE.Material;
  quality: RenderQuality;
  onOpen?: () => void;
}

function HouseSheds({ house, sheds, count, open, number, crowded, lift, material, quality, onOpen }: HouseShedsProps) {
  const { t } = useI18n();
  const { eavesHeight, ridgeHeight, roofType, roofSheet, housingSystem } = house;
  const { lengthM, widthM } = sheds[0];
  const { shape, top } = useMemo(() => {
    const layout = buildShedLayout({ length: lengthM, width: widthM, eavesHeight, ridgeHeight, roofType });
    return { shape: buildingShape(layout, { roofSheet, housingSystem }, quality), top: layout.ridgeHeight };
  }, [lengthM, widthM, eavesHeight, ridgeHeight, roofType, roofSheet, housingSystem, quality]);
  const items = useMemo(() => [shape], [shape]);
  useDisposal(items);
  const set = useMemo(() => sheds.reduce((all, shed) => all.add([shed.x, 0, shed.z], 1), new InstanceSet()), [sheds]);

  const named = sheds[Math.floor((sheds.length - 1) / 2)];
  const label = (
    <span
      className={cn(
        'flex max-w-48 gap-1 whitespace-nowrap rounded-full border-2 px-2.5 py-1 text-label-13 font-semibold shadow-elevated',
        open ? 'border-card bg-primary text-primary-foreground' : 'border-primary bg-card text-foreground transition-transform group-hover/shed:scale-110 motion-reduce:transition-none'
      )}
    >
      <span>{number}</span>
      <span className={cn('truncate', crowded && 'hidden sm:inline')}>{house.name}</span>
      {crowded ? null : <span className="shrink-0">· {count === 1 ? t('groups.shedsOne') : t('groups.sheds', { count })}</span>}
    </span>
  );
  return (
    <group name={`land-house-${house.id}`}>
      <InstancedPart name={`land-sheds-${house.id}`} set={set} geometry={shape} material={material} castShadow={quality !== 'lite'} receiveShadow={quality !== 'lite'} />
      {open ? (
        <Html center position={[named.x, top + 1 + lift, named.z]} zIndexRange={[13, 0]} style={{ pointerEvents: 'none' }}>
          <div aria-hidden="true">{label}</div>
        </Html>
      ) : onOpen ? (
        <Html center position={[named.x, top + 1 + lift, named.z]} zIndexRange={[14, 0]}>
          {/* As with the names in OtherSheds: the list under the plan opens the same houses by keyboard. */}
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
        </Html>
      ) : null}
    </group>
  );
}

interface LandShedsProps {
  fit: LandFit;
  houses: LandHouse[];
  openHouseId: string;
  quality: RenderQuality;
  /** Opens a house; without it the names are not shown, as in OtherSheds. */
  onOpenHouse?: (id: string) => void;
}

/** Every shed that has a place on the land, as light buildings; the open house's first shed is drawn in full by the scene. */
export function LandSheds({ fit, houses, openHouseId, quality, onOpenHouse }: LandShedsProps) {
  const place = useMemo(() => plotInScene(fit, openHouseId), [fit, openHouseId]);
  const rows = useMemo(
    () =>
      houses
        .map((house, i) => {
          const all = fit.placed.filter((shed) => shed.houseId === house.id);
          return { house, number: i + 1, count: all.length, sheds: house.id === openHouseId ? all.filter((shed) => shed.index !== 0) : all };
        })
        .filter((row) => row.sheds.length > 0),
    [fit, houses, openHouseId]
  );
  const material = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide }), []);
  const items = useMemo(() => [material], [material]);
  useDisposal(items);
  return (
    <group name="land-sheds" position={[place.x, 0, place.z]}>
      {rows.map(({ house, number, sheds, count }, i) => (
        <HouseSheds
          key={house.id}
          house={house}
          sheds={sheds}
          count={count}
          open={house.id === openHouseId}
          number={number}
          crowded={houses.length > 4}
          lift={(i % 3) * 3}
          material={material}
          quality={quality}
          onOpen={onOpenHouse ? () => onOpenHouse(house.id) : undefined}
        />
      ))}
    </group>
  );
}
