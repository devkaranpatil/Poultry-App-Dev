import { useMemo } from 'react';
import { Html } from '@react-three/drei';
import { useI18n } from '@/context/I18nContext';
import type { PlacedShed } from '@/lib/farmYard';
import { optionKey, type BirdType } from '@/types/farm';
import type { RenderQuality } from './ShedScene';
import { buildShedLayout } from './shedLayout';
import { ShedEntryModel, ShedFloor, ShedFrame, ShedRoof, ShedWalls } from './ShedStructure';

/** One shed of another bird: the building itself, without its birds and equipment. */
function OtherShed({ shed, x, quality, onOpen }: PlacedShed & { quality: RenderQuality; onOpen?: () => void }) {
  const { t } = useI18n();
  const layout = useMemo(() => buildShedLayout(shed), [shed]);
  return (
    <group name={`other-shed-${shed.birdType}`} position={[x, 0, 0]}>
      <ShedFloor layout={layout} />
      <ShedFrame layout={layout} frame={shed.frameMaterial} />
      <ShedRoof layout={layout} sheet={shed.roofSheet} quality={quality} />
      <ShedWalls layout={layout} sideWalls={shed.sideWalls} housing={shed.housingSystem} quality={quality} />
      <ShedEntryModel layout={layout} entry={shed.entry} closed={shed.sideWalls === 'closed-tunnel'} quality={quality} />
      {onOpen ? (
        <Html center position={[0, layout.ridgeHeight + 1, 0]} zIndexRange={[14, 0]}>
          {/* As with the part names: the buttons for the sheds under the model do the same by keyboard. */}
          <button
            type="button"
            tabIndex={-1}
            aria-hidden="true"
            data-testid={`other-shed-${shed.birdType}`}
            onPointerDown={(event) => event.stopPropagation()}
            onPointerUp={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onOpen();
            }}
            className="group/shed flex min-h-11 min-w-11 items-center justify-center"
          >
            <span className="whitespace-nowrap rounded-full border-2 border-primary bg-card px-3 py-1 text-label-13 font-semibold text-foreground shadow-elevated transition-transform group-hover/shed:scale-110 motion-reduce:transition-none">
              {t(optionKey('bird', shed.birdType))} · {shed.shedCount === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: shed.shedCount })}
            </span>
          </button>
        </Html>
      ) : null}
    </group>
  );
}

/** The farm's sheds for other birds, one building for each kind, as the open sheds are drawn as one. */
export function OtherSheds({ placed, quality, onOpen }: { placed: PlacedShed[]; quality: RenderQuality; onOpen?: (bird: BirdType) => void }) {
  return placed.map(({ shed, x }) => <OtherShed key={shed.birdType} shed={shed} x={x} quality={quality} onOpen={onOpen ? () => onOpen(shed.birdType) : undefined} />);
}
