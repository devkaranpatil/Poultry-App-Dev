import { useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { floorGrid, lessSpacePct, spaceFigures, spaceWords, squareSide, type BirdSpace } from './birdSpace';
import { InstanceSet } from './instanceSet';
import { InstancedPart } from './instancing';
import type { Insets } from './landView';
import { SpreadLabels, type SceneLabel } from './LandSheds';
import { LITTER_TOP } from './ShedInterior';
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

/**
 * The space each bird has. On the floor of the open shed, one square for each bird; beside the shed, blocks of a hundred
 * squares to the same scale for the space now, the usual figure and the ages asked for.
 */
export function BirdSpaceFloor({ words = true, clear, beside = false, ...space }: BirdSpace & { words?: boolean; clear?: Insets; /** On a phone: each block's words stand beside it, on two lines, so they do not hide it. */ beside?: boolean }) {
  const { t } = useI18n();
  const { length, width, birds, sqftPerBird, normSqftPerBird, normSource, ages, cages, quality } = space;
  const less = lessSpacePct(sqftPerBird, normSqftPerBird);
  const grid = useMemo(
    () => floorGrid({ length, width, birds, sqftPerBird, normSqftPerBird: null, normSource: null, cages, quality }),
    [cages, length, width, birds, sqftPerBird, quality]
  );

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
    let z = length / 2;
    return spaceFigures({ length, width, birds: 0, sqftPerBird, normSqftPerBird, normSource, ages, quality: 'lite' }, t, beside).map((figure) => {
      const side = squareSide(figure.sqft);
      const size = side * BLOCK_SIDE;
      const x = -width / 2 - 1.5 - size / 2;
      const set = new InstanceSet();
      for (let i = 0; i < BLOCK_SIDE * BLOCK_SIDE; i += 1) {
        set.add([x + ((i % BLOCK_SIDE) + 0.5 - BLOCK_SIDE / 2) * side, 0.03, z - (Math.floor(i / BLOCK_SIDE) + 0.5) * side], [side, 1, side]);
      }
      // In front of the block, so its words do not hide its squares.
      const at: [number, number, number] = beside ? [x - size / 2 - 4, 0.1, z - size / 2] : [x, 0.1, z + BLOCK_GAP * 0.4];
      z -= size + BLOCK_GAP;
      return { ...figure, set, at };
    });
  }, [sqftPerBird, normSqftPerBird, normSource, ages, length, width, t, beside]);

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
  const { warning, lines } = spaceWords(space, t);
  const labels: SceneLabel[] = [
    ...blocks.map((block) => ({
      id: block.key,
      at: block.at,
      node: (
        <span
          aria-hidden="true"
          className={cn('block border-2 bg-card font-semibold', beside ? 'w-24 rounded-xl px-1.5 py-0.5 text-center text-label-12 leading-tight' : 'whitespace-nowrap rounded-full px-3 py-0.5 text-label-13', block.tight ? 'border-dashed border-warning text-warning' : 'border-primary text-foreground')}
        >
          {block.words}
        </span>
      ),
    })),
    ...(words ? [{
      id: 'words',
      at: [-width / 4, 0.1, length / 2 + 4] as [number, number, number],
      node: (
        <div aria-hidden="true" data-testid="bird-space-words" className="w-56 rounded-xl border border-border bg-card/95 px-3 py-2 text-label-13 leading-snug text-foreground">
          {warning ? <p className="font-semibold text-warning">{warning}</p> : null}
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ),
    }] : []),
  ];
  return (
    <group name="bird-space" userData={{ birds, shown: grid?.shown ?? 0, lessSpacePct: less }}>
      <InstancedPart name="bird-space-floor" set={floor} geometry={less > 0 ? built.crossed : built.plain} material={built.material} receiveShadow={quality !== 'lite'} />
      {blocks.map((block) => (
        <InstancedPart key={block.key} name={`bird-space-${block.key}`} set={block.set} geometry={block.tight ? built.crossed : built.plain} material={built.material} receiveShadow={quality !== 'lite'} />
      ))}
      <SpreadLabels labels={labels} zIndexRange={[13, 0]} clear={clear} />
    </group>
  );
}
