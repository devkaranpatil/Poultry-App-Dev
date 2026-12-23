import type { ReactNode } from 'react';
import { Check, CloudFog, CloudRain, CloudSun, MapPin, Moon, Mountain, Snowflake, Sun, Sunrise, Sunset, type LucideIcon } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useI18n } from '@/context/I18nContext';
import {
  ENVIRONMENTS,
  environmentForLocation,
  landscapesFor,
  type EnvironmentChoice,
  type EnvironmentId,
  type WeatherId,
} from '@/lib/sceneEnvironment';
import { useSkyWords } from '@/hooks/useSkyWords';
import type { DayClock, DayPhase } from '@/lib/dayClock';
import { cn } from '@/lib/utils';

/** A small picture of each landscape for its tile: sky at the top, horizon, ground. */
const SWATCH: Record<EnvironmentId, { sky: string; horizon: string; ground: string }> = {
  plains: { sky: '#bcd9ef', horizon: '#7fa35a', ground: '#6f9a45' },
  deccan: { sky: '#c9dcea', horizon: '#9a7b52', ground: '#a0583a' },
  coastal: { sky: '#a9d4ec', horizon: '#2f7d4a', ground: '#4f8f3a' },
  arid: { sky: '#e3e0cf', horizon: '#d8b878', ground: '#e0c48c' },
  hills: { sky: '#c6d7d2', horizon: '#3f7a4c', ground: '#4c8a43' },
  mountains: { sky: '#b8cfe6', horizon: '#eef3f7', ground: '#5d7f4a' },
};

const PHASE_ICON: Record<DayPhase, LucideIcon> = { night: Moon, dawn: Sunrise, morning: Sun, midday: Sun, afternoon: Sun, dusk: Sunset };
const WEATHER_ICON: Record<WeatherId, LucideIcon> = { clear: CloudSun, rain: CloudRain, fog: CloudFog, snow: Snowflake };

function Swatch({ id, className }: { id: EnvironmentId; className?: string }) {
  const { sky, horizon, ground } = SWATCH[id];
  return (
    <span
      aria-hidden
      className={cn('block shrink-0 rounded-md border border-black/10', className)}
      style={{ background: `linear-gradient(to bottom, ${sky} 0 45%, ${horizon} 45% 62%, ${ground} 62% 100%)` }}
    />
  );
}

interface EnvironmentPickerProps {
  choice: EnvironmentChoice;
  /** The landscape being drawn (the pick, or the location's own when the pick is Auto or does not fit). */
  environment: EnvironmentId;
  clock: DayClock;
  state: string;
  district: string;
  onChoiceChange: (choice: EnvironmentChoice) => void;
  /** The time and weather sliders, when they have no room over the model (a phone). */
  children?: ReactNode;
}

const tile = (active: boolean, disabled = false) =>
  cn(
    'relative flex min-w-0 items-center gap-2 rounded-lg border p-1.5 text-left text-xs transition-colors duration-150',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
    disabled
      ? 'cursor-not-allowed border-dashed border-border text-muted-foreground opacity-45'
      : active
        ? 'border-primary bg-primary/10 text-foreground'
        : 'border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground'
  );

/** The landscapes around the shed. Those not found around the place stay in view, greyed, with the reason. */
export function LandscapeChoices({ choice, environment, state, district, onChoiceChange }: Pick<EnvironmentPickerProps, 'choice' | 'environment' | 'state' | 'district' | 'onChoiceChange'>) {
  const { t } = useI18n();
  const place = district || state;
  const local = environmentForLocation(state, district);
  const allowedLand = landscapesFor(state, district);
  return (
    <>
      <div role="radiogroup" aria-label={t('scene.landscape')} className="space-y-1.5">
        <button type="button" role="radio" aria-checked={choice === 'auto'} onClick={() => onChoiceChange('auto')} className={cn(tile(choice === 'auto'), 'w-full')}>
          <MapPin className="ml-1 h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium text-foreground">{t('scene.auto')}</span>
            <span className="block truncate text-label-12">
              {place ? t('scene.autoFor', { environment: t(`scene.env.${local}`), place }) : t('scene.autoNoPlace')}
            </span>
          </span>
          {choice === 'auto' ? <Check className="h-3.5 w-3.5 shrink-0 text-primary" /> : null}
        </button>
        <div className="grid grid-cols-2 gap-1.5">
          {ENVIRONMENTS.map((id) => {
            const off = !allowedLand.includes(id);
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={choice === id && !off}
                disabled={off}
                data-testid={`landscape-${id}`}
                onClick={() => onChoiceChange(id)}
                title={off ? t('scene.notHere', { place }) : t(`scene.envDesc.${id}`)}
                className={tile(choice === id && !off, off)}
              >
                <Swatch id={id} className="h-7 w-9" />
                <span className="min-w-0 truncate font-medium">{t(`scene.env.${id}`)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <p className="mt-1.5 text-label-12 leading-snug text-muted-foreground">{t(`scene.envDesc.${environment}`)}</p>
      {place && allowedLand.length < ENVIRONMENTS.length ? (
        <p className="mt-1 text-label-12 leading-snug text-muted-foreground" data-testid="landscape-limited">
          {t('scene.limited', { place, environment: t(`scene.env.${local}`) })}
        </p>
      ) : null}
    </>
  );
}

/**
 * Where the shed stands: the landscape around it, with the time and weather shown on the button (SkyBar sets them).
 * Auto follows the location (each state, and some districts, has its own). Only landscapes found around the place can
 * be picked (no desert in the Himalaya); the others stay in view, greyed, with the reason, so the grower sees why.
 */
export function EnvironmentPicker({ choice, environment, clock, state, district, onChoiceChange, children }: EnvironmentPickerProps) {
  const { t } = useI18n();
  const { phase, weather } = useSkyWords(clock);
  const PhaseIcon = PHASE_ICON[phase];
  const WeatherIcon = WEATHER_ICON[weather];

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="glass pointer-events-auto flex h-9 items-center gap-2 rounded-xl coarse:h-11 px-2 text-xs font-medium text-foreground shadow-soft transition-colors hover:bg-muted/60"
          aria-label={t('scene.picker', { environment: t(`scene.env.${environment}`), sky: t(`scene.phase.${phase}`) })}
          data-testid="environment-picker"
          data-environment={environment}
          data-phase={phase}
          data-weather={weather}
        >
          <Swatch id={environment} className="h-5 w-7" />
          <span className="hidden max-w-[9rem] truncate sm:inline">{t(`scene.env.${environment}`)}</span>
          {choice === 'auto' ? (
            <span className="hidden rounded bg-muted px-1 py-px text-label-12 font-semibold uppercase tracking-wide text-muted-foreground sm:inline">
              {t('scene.auto')}
            </span>
          ) : null}
          <PhaseIcon className="h-3.5 w-3.5 text-muted-foreground" />
          {weather !== 'clear' ? <WeatherIcon className="h-3.5 w-3.5 text-muted-foreground" /> : null}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={8} className="w-[19rem] space-y-3 p-3" data-testid="environment-panel">
        <section>
          <h3 className="mb-1.5 flex items-center gap-1.5 text-label-12 font-semibold uppercase tracking-wide text-muted-foreground">
            <Mountain className="h-3.5 w-3.5" />
            {t('scene.landscape')}
          </h3>
          <LandscapeChoices choice={choice} environment={environment} state={state} district={district} onChoiceChange={onChoiceChange} />
        </section>

        {children ? (
          <section>
            <h3 className="mb-1.5 flex items-center gap-1.5 text-label-12 font-semibold uppercase tracking-wide text-muted-foreground">
              <Sun className="h-3.5 w-3.5" />
              {t('scene.skyBar')}
            </h3>
            {children}
          </section>
        ) : null}
        <p className="text-label-12 leading-snug text-muted-foreground">{t('scene.lookOnly')}</p>
      </PopoverContent>
    </Popover>
  );
}
