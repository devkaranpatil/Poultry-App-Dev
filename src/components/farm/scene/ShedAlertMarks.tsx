import { Html } from '@react-three/drei';
import { useI18n } from '@/context/I18nContext';
import type { PlacedShed } from '@/lib/farmYard';
import type { ShedAlerts } from '@/lib/work';
import type { BirdType, FarmConfig } from '@/types/farm';

export interface SceneAlerts {
  byBird: Partial<Record<BirdType, ShedAlerts>>;
  onOpen: () => void;
}

/** Over each shed whose birds need something today: how many things, red when one cannot wait. Opens Today. */
export function ShedAlertMarks({ config, placed, alerts }: { config: Pick<FarmConfig, 'birdType' | 'ridgeHeight'>; placed: PlacedShed[]; alerts: SceneAlerts }) {
  const { t } = useI18n();
  const sheds = [{ bird: config.birdType, x: 0, top: config.ridgeHeight }, ...placed.map(({ shed, x }) => ({ bird: shed.birdType, x, top: shed.ridgeHeight + 2 }))];
  return sheds.map(({ bird, x, top }) => {
    const mark = alerts.byBird[bird];
    if (!mark) return null;
    return (
      <Html key={bird} center position={[x, top + 2.2, 0]} zIndexRange={[16, 0]}>
        {/* As with the part names: the Today button says and does the same by keyboard. */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden="true"
          data-testid={`shed-alert-${bird}`}
          data-level={mark.level}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation();
            alerts.onOpen();
          }}
          className="flex min-h-11 min-w-11 items-center justify-center"
        >
          <span className={`flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-card px-3 py-1 text-label-13 font-bold shadow-elevated ${mark.level === 'now' ? 'bg-destructive text-destructive-foreground' : 'bg-warning text-background'}`}>
            {t(mark.count === 1 ? 'work.markOne' : 'work.mark', { count: mark.count })}
          </span>
        </button>
      </Html>
    );
  });
}
