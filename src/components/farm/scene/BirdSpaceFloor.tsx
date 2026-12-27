import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { SQUARE_CAP, lessSpacePct, spaceGrid, squareSide, type SpaceByAge } from './birdSpace';
import { InstanceSet } from './instanceSet';
import { InstancedPart } from './instancing';
import { LITTER_TOP } from './ShedInterior';
import type { RenderQuality } from './shedLayout';
import { useDisposal } from './structureHelpers';

/** Each block beside the shed is for this many birds, ten by ten: one square alone would be too small to see. */
const BLOCK_SIDE = 10;
const BLOCK_GAP = 1.6;

function tile(width: number, depth: number, color: string, y: number, turn = 0): THREE.BufferGeometry {
  const plane = new THREE.PlaneGeometry(width, depth).rotateX(-Math.PI / 2).rotateY(turn).translate(0, y, 0);
  const { r, g, b } = new THREE.Color(color);
  plane.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: plane.attributes.position.count }, () => [r, g, b]).flat(), 3));
  return plane;
}

/** One bird's square, 1 by 1: a dark rim with a plain middle, or crossed through when the space is tight. */
function squareShape(tight: boolean): THREE.BufferGeometry {
  const pieces = tight
    ? [tile(0.96, 0.96, '#6e2508', 0), tile(0.76, 0.76, '#f3b63f', 0.004), tile(1.0, 0.13, '#6e2508', 0.008, Math.PI / 4), tile(1.0, 0.13, '#6e2508', 0.008, -Math.PI / 4)]
    : [tile(0.96, 0.96, '#1f6b45', 0), tile(0.8, 0.8, '#e6f2e2', 0.004)];
  const whole = mergeGeometries(pieces);
  for (const piece of pieces) piece.dispose();
  return whole;
}

const feet = (value: number) => String(Math.round(value * 100) / 100);

export interface BirdSpaceFloorProps {
  /** The open shed's floor in metres, and the birds in this one shed. */
  length: number;
  width: number;
  birds: number;
  sqftPerBird: number;
  /** The official figure for this bird and shed; null when there is none. */
  normSqftPerBird: number | null;
  /** Space by age to compare with (BROILER_SPACE_BY_AGE.ages, or only the one chosen). */
  ages?: readonly SpaceByAge[];
  /** Hens in cages: the figure is shed floor for each hen, so nothing is marked on the floor under the cages. */
  cages?: boolean;
  quality: RenderQuality;
}

/**
 * The space each bird has. On the floor of the open shed, one square for each bird; beside the shed, blocks of a hundred
 * squares to the same scale for the space now, the official figure and the ages asked for.
 */
export function BirdSpaceFloor({ length, width, birds, sqftPerBird, normSqftPerBird, ages, cages = false, quality }: BirdSpaceFloorProps) {
  const { t } = useI18n();
  const less = lessSpacePct(sqftPerBird, normSqftPerBird);
  const grid = useMemo(() => (cages ? null : spaceGrid({ length, width, birds, sqftPerBird }, SQUARE_CAP[quality])), [cages, length, width, birds, sqftPerBird, quality]);

  const floor = useMemo(() => {
    const set = new InstanceSet();
    if (!grid) return set;
    const x0 = (-grid.cols * grid.cellWidth) / 2;
    // From the door end, where the farmer walks in.
    for (let i = 0; i < grid.shown; i += 1) {
      set.add([x0 + ((i % grid.cols) + 0.5) * grid.cellWidth, LITTER_TOP + 0.01, length / 2 - (Math.floor(i / grid.cols) + 0.5) * grid.cellLength], [grid.cellWidth, 1, grid.cellLength]);
    }
    return set;
  }, [grid, length]);

  const blocks = useMemo(() => {
    const wanted = [
      { key: 'now', sqft: sqftPerBird, tight: less > 0, words: t('land.view.space.now', { n: feet(sqftPerBird) }) },
      ...(normSqftPerBird === null ? [] : [{ key: 'official', sqft: normSqftPerBird, tight: false, words: t('land.view.space.official', { n: feet(normSqftPerBird) }) }]),
      ...(ages ?? []).map((age) => ({ key: `day-${age.fromDay}`, sqft: age.sqftPerBird, tight: false, words: t('land.view.space.age', { from: age.fromDay, to: age.toDay, n: feet(age.sqftPerBird) }) })),
    ].filter((block) => squareSide(block.sqft) > 0);
    let z = length / 2;
    return wanted.map((block) => {
      const side = squareSide(block.sqft);
      const size = side * BLOCK_SIDE;
      const x = -width / 2 - 1.5 - size / 2;
      const set = new InstanceSet();
      for (let i = 0; i < BLOCK_SIDE * BLOCK_SIDE; i += 1) {
        set.add([x + ((i % BLOCK_SIDE) + 0.5 - BLOCK_SIDE / 2) * side, 0.03, z - (Math.floor(i / BLOCK_SIDE) + 0.5) * side], [side, 1, side]);
      }
      // In front of the block, so its words do not hide its squares.
      const at: [number, number, number] = [x, 0.1, z + BLOCK_GAP * 0.4];
      z -= size + BLOCK_GAP;
      return { ...block, set, at };
    });
  }, [sqftPerBird, normSqftPerBird, ages, less, length, width, t]);

  const built = useMemo(
    () => ({
      plain: squareShape(false),
      crossed: squareShape(true),
      material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    }),
    []
  );
  const items = useMemo(() => Object.values(built), [built]);
  useDisposal(items);

  if (blocks.length === 0) return null;
  const lines = [
    cages
      ? t('land.view.space.cage')
      : grid
        ? grid.shown < Math.floor(birds)
          ? t('land.view.space.part', { shown: formatNumber(grid.shown), birds: formatNumber(birds) })
          : t('land.view.space.all', { birds: formatNumber(birds) })
        : t('land.view.space.none'),
    t('land.view.space.blocks'),
  ];
  return (
    <group name="bird-space" userData={{ birds, shown: grid?.shown ?? 0, lessSpacePct: less }}>
      <InstancedPart name="bird-space-floor" set={floor} geometry={less > 0 ? built.crossed : built.plain} material={built.material} receiveShadow={quality !== 'lite'} />
      {blocks.map((block, i) => (
        <group key={block.key}>
          <InstancedPart name={`bird-space-${block.key}`} set={block.set} geometry={block.tight ? built.crossed : built.plain} material={built.material} receiveShadow={quality !== 'lite'} />
          <Html position={block.at} zIndexRange={[13, 0]} style={{ pointerEvents: 'none' }}>
            {/* The words hang under the nearest block's figure, so the two never lie on each other. */}
            <div aria-hidden="true" className="flex w-56 -translate-x-14 -translate-y-3.5 flex-col items-start gap-1.5">
              <span
                className={cn('block whitespace-nowrap rounded-full border-2 bg-card px-3 py-0.5 text-label-13 font-semibold', block.tight ? 'border-dashed border-warning text-warning' : 'border-primary text-foreground')}
              >
                {block.words}
              </span>
              {i === 0 ? (
                <div data-testid="bird-space-words" className="rounded-xl border border-border bg-card/95 px-3 py-2 text-label-13 leading-snug text-foreground">
                  {less > 0 ? <p className="font-semibold text-warning">{t('land.view.space.tight', { pct: less })}</p> : null}
                  {lines.map((line) => (
                    <p key={line}>{line}</p>
                  ))}
                </div>
              ) : null}
            </div>
          </Html>
        </group>
      ))}
    </group>
  );
}
