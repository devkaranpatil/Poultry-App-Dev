import { CloudFog, CloudLightning, Moon, Pause, Play, Snowflake, type LucideIcon } from 'lucide-react';
import { Slider } from '@/components/ui/slider';
import { useI18n } from '@/context/I18nContext';
import { dayPhase, hourLabel, stormStage, useDayClock, type DayClock, type Veil } from '@/lib/dayClock';
import { weathersFor } from '@/lib/sceneEnvironment';
import { cn } from '@/lib/utils';

const TRACK = '[&>span:first-child]:h-1.5 [&>span:first-child>span]:bg-transparent';
const VEIL_BUTTONS: Array<{ id: Exclude<Veil, 'none'>; icon: LucideIcon }> = [
  { id: 'fog', icon: CloudFog },
  { id: 'snow', icon: Snowflake },
];

interface SkyBarProps {
  clock: DayClock;
  state: string;
  district: string;
  /** Over the model on a wide screen; inside the surroundings panel on a phone. */
  floating: boolean;
}

/**
 * The time of day and the weather over the shed, each a slider, with a button that plays the day through. Fog and snow
 * are switches beside them, offered only where the place gets them. For looking only: no cost or profit reads them.
 */
export function SkyBar({ clock, state, district, floating }: SkyBarProps) {
  const { t, language } = useI18n();
  const minutes = useDayClock(clock, (day) => Math.round(day.hour * 12) * 5);
  const storm = useDayClock(clock, (day) => Math.round(day.storm * 100));
  const veil = useDayClock(clock, (day) => day.veil);
  const playing = useDayClock(clock, (day) => day.playing);
  const time = hourLabel(minutes / 60, language);
  const phase = t(`scene.phase.${dayPhase(minutes / 60)}`);
  const weather = t(`scene.storm.${stormStage(storm / 100)}`);
  const allowed = weathersFor(state, district);
  const place = district || state || '-';

  const button = (active: boolean) =>
    cn(
      'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition-colors coarse:h-11 coarse:w-11',
      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40',
      active ? 'border-primary bg-primary/15 text-foreground' : 'border-border text-muted-foreground hover:text-foreground'
    );

  return (
    <div
      role="group"
      aria-label={t('scene.skyBar')}
      data-testid="sky-bar"
      className={cn(
        'pointer-events-auto',
        floating ? 'glass flex w-full max-w-[42rem] items-center gap-3 rounded-2xl px-3 py-2 shadow-soft' : 'space-y-3'
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <button
          type="button"
          className={button(playing)}
          aria-label={t(playing ? 'scene.pauseDay' : 'scene.playDay')}
          title={t(playing ? 'scene.pauseDay' : 'scene.playDay')}
          data-testid="play-day"
          onClick={() => {
            clock.set({ playing: !playing });
            if (playing) clock.save();
          }}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <div className="min-w-0 flex-1">
          <p className="mb-1 flex items-baseline justify-between gap-2 text-label-12">
            <span className="truncate text-muted-foreground">{phase}</span>
            <span className="shrink-0 font-mono font-medium tabular-nums text-foreground" data-testid="day-time">{time}</span>
          </p>
          <div className="flex items-center gap-1.5">
            <Moon className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
            <Slider
              aria-label={t('scene.timeTitle')}
              aria-valuetext={`${time}, ${phase}`}
              min={0}
              max={24}
              step={0.25}
              value={[minutes / 60]}
              onValueChange={([hour]) => clock.set({ hour, playing: false })}
              // With the keyboard this comes before the change above, so it sets the value itself.
              onValueCommit={([hour]) => {
                clock.set({ hour, playing: false });
                clock.save();
              }}
              className={cn(
                TRACK,
                '[&>span:first-child]:bg-[linear-gradient(90deg,#0f1d3a_0_18%,#e8955f_25%,#8ec5ef_34%,#cfe7f8_50%,#8ec5ef_66%,#e8955f_75%,#0f1d3a_82%_100%)]'
              )}
            />
          </div>
        </div>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <div className="min-w-0 flex-1">
          <p className="mb-1 flex items-baseline justify-between gap-2 text-label-12">
            <span className="truncate text-muted-foreground">{t('scene.weatherTitle')}</span>
            <span className="shrink-0 font-medium text-foreground" data-testid="day-weather">{weather}</span>
          </p>
          <div className="flex items-center gap-1.5">
            <Slider
              aria-label={t('scene.weatherTitle')}
              aria-valuetext={weather}
              min={0}
              max={100}
              step={5}
              value={[storm]}
              onValueChange={([value]) => clock.set({ storm: value / 100 })}
              // With the keyboard this comes before the change above, so it sets the value itself.
              onValueCommit={([value]) => {
                clock.set({ storm: value / 100 });
                clock.save();
              }}
              className={cn(TRACK, '[&>span:first-child]:bg-[linear-gradient(90deg,#8ec5ef,#b6c0c9_40%,#6b7885_70%,#2f3947)]')}
            />
            <CloudLightning className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />
          </div>
        </div>
        {VEIL_BUTTONS.map(({ id, icon: Icon }) => {
          const off = !allowed.includes(id);
          const name = t(`scene.weather.${id}`);
          const label = off ? t('scene.noWeather', { weather: name, place }) : name;
          return (
            <button
              key={id}
              type="button"
              className={button(veil === id && !off)}
              aria-pressed={veil === id && !off}
              aria-label={label}
              title={label}
              disabled={off}
              data-testid={`weather-${id}`}
              onClick={() => {
                clock.set({ veil: veil === id ? 'none' : id });
                clock.save();
              }}
            >
              <Icon className="h-4 w-4" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
