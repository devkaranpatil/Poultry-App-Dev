import { Check, MapPin } from 'lucide-react';
import { useI18n } from '@/context/I18nContext';
import {
  ENVIRONMENTS,
  environmentForLocation,
  landscapesFor,
  type EnvironmentChoice,
  type EnvironmentId,
} from '@/lib/sceneEnvironment';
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

interface LandscapeChoicesProps {
  choice: EnvironmentChoice;
  /** The landscape being drawn (the pick, or the location's own when the pick is Auto or does not fit). */
  environment: EnvironmentId;
  state: string;
  district: string;
  onChoiceChange: (choice: EnvironmentChoice) => void;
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
export function LandscapeChoices({ choice, environment, state, district, onChoiceChange }: LandscapeChoicesProps) {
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
