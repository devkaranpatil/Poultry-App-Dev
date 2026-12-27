import { useMemo } from 'react';
import type { PlacedShed } from '@/lib/farmYard';
import type { RenderQuality } from './ShedScene';
import { buildShedLayout } from './shedLayout';
import { ShedEntryModel, ShedFloor, ShedFrame, ShedRoof, ShedWalls } from './ShedStructure';

/** One shed of another house: the building itself, without its birds and equipment. */
function OtherShed({ shed, x, quality }: PlacedShed & { quality: RenderQuality }) {
  const layout = useMemo(() => buildShedLayout(shed), [shed]);
  return (
    <group name={`other-shed-${shed.birdType}`} userData={{ house: shed.id }} position={[x, 0, 0]}>
      <ShedFloor layout={layout} />
      <ShedFrame layout={layout} frame={shed.frameMaterial} />
      <ShedRoof layout={layout} sheet={shed.roofSheet} quality={quality} />
      <ShedWalls layout={layout} sideWalls={shed.sideWalls} housing={shed.housingSystem} quality={quality} />
      <ShedEntryModel layout={layout} entry={shed.entry} closed={shed.sideWalls === 'closed-tunnel'} quality={quality} />
    </group>
  );
}

/** The name over another house's shed, to tap. The buttons for the houses under the model do the same by keyboard. */
export function OtherShedName({ house, bird, words, onOpen }: { house: string; bird: string; words: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-hidden="true"
      title={words}
      data-testid={`other-shed-${bird}`}
      data-house={house}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      className="group/shed flex min-h-11 min-w-11 items-center justify-center"
    >
      <span className="block max-w-56 truncate rounded-full border-2 border-primary bg-card px-3 py-1 text-label-13 font-semibold text-foreground shadow-elevated transition-transform group-hover/shed:scale-110 motion-reduce:transition-none">
        {words}
      </span>
    </button>
  );
}

/** The farm's other houses, one building for each, as the open sheds are drawn as one. */
export function OtherSheds({ placed, quality }: { placed: PlacedShed[]; quality: RenderQuality }) {
  return placed.map(({ shed, x }) => <OtherShed key={shed.id} shed={shed} x={x} quality={quality} />);
}
