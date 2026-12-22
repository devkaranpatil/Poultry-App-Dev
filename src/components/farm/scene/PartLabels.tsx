import { Html } from '@react-three/drei';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import type { FarmConfig } from '@/types/farm';

/** The parts of the shed with a named button on the model. */
export type ModelPart = 'birds' | 'roof' | 'feed' | 'water' | 'size';

/** Around the outside of the shed, far enough apart that the names never sit on each other. */
function placesFor({ length, width, eavesHeight, ridgeHeight }: FarmConfig): Record<ModelPart, [number, number, number]> {
  return {
    roof: [0, ridgeHeight, -length * 0.12],
    // Above the door, which is itself a part to tap.
    birds: [0, eavesHeight * 1.05, length / 2],
    feed: [width / 2, eavesHeight * 0.5, length * 0.24],
    water: [width / 2, eavesHeight * 0.5, -length * 0.1],
    size: [width / 2, 0, length / 2],
  };
}

/**
 * The names stand on the picture itself, which screen readers get as one image, so they are left out of it: the list of
 * farm parts beside the model opens the same places by keyboard.
 */
export function PartLabels({ config, opened, onOpen }: { config: FarmConfig; opened: ModelPart | null; onOpen: (part: ModelPart) => void }) {
  const { t } = useI18n();
  const places = placesFor(config);
  return (Object.keys(places) as ModelPart[])
    .filter((part) => part !== opened)
    .map((part) => (
      <Html key={part} center position={places[part]} zIndexRange={[15, 0]}>
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          data-testid={`part-${part}`}
          // The scene behind would take the same press as a tap on the shed or the empty ground.
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            onOpen(part);
          }}
          className="group/part flex min-h-11 min-w-11 items-center justify-center"
        >
          <span className={cn('whitespace-nowrap rounded-full border-2 border-white bg-primary px-3 py-1 text-label-13 font-semibold text-primary-foreground shadow-elevated', 'transition-transform group-hover/part:scale-110 motion-reduce:transition-none')}>
            {t(`part.${part}`)}
          </span>
        </button>
      </Html>
    ));
}
