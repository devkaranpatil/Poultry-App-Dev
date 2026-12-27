import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { LimitList } from '@/components/start/result/LimitList';
import { landAreaText } from '@/components/start/result/limitText';
import { Button } from '@/components/ui/button';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { squarePlotSqm } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses } from '@/lib/shedGroups';
import type { HouseFootprint } from '@/types/land';
import poultryLimits from '../../../shared/poultry-limits.json';

/**
 * The greeting beside the 3D model, which it never covers: the farm, how the suggestion met the goal, and the land.
 * The farm and land lines follow the farm as it is edited. Close hides it for good.
 */
export function WelcomeNote() {
  const { t } = useI18n();
  const farm = useFarm();
  const id = useId();
  const { welcome, config } = farm;
  const land = config.land ?? null;
  // Only the sheds and the kept ground move the answers, and the square plot takes a while to search for.
  const sheds = JSON.stringify([houseFootprints(config), land?.reservedSqm]);
  const fits = useMemo(() => (land ? fitOnLand(land, (JSON.parse(sheds) as [HouseFootprint[]])[0]).fits : null), [land, sheds]);
  const [square, setSquare] = useState<{ of: string; areaSqm: number | null } | null>(null);
  const latest = useRef(config);
  latest.current = config;
  const hasLand = land !== null;
  useEffect(() => {
    if (!hasLand) return;
    // After the note is on the screen.
    const timer = window.setTimeout(() => setSquare({ of: sheds, areaSqm: squarePlotSqm(latest.current) }), 0);
    return () => window.clearTimeout(timer);
  }, [sheds, hasLand]);
  const needed = square?.of === sheds ? square.areaSqm : null;
  if (!welcome) return null;
  const { notes } = welcome;
  const list = houses(config);
  const birds = list.reduce((sum, house) => sum + house.birds, 0);
  const shedCount = list.reduce((sum, house) => sum + house.shedCount, 0);
  return (
    <section
      aria-labelledby={id}
      className="mb-5 rounded-card border border-border bg-card p-4 text-copy-15"
    >
      <div className="flex items-start justify-between gap-2">
        <h2 id={id} className="font-display text-lg font-extrabold">
          {t('farm.welcome.title')}
        </h2>
        <Button type="button" variant="outline" className="-mr-1 -mt-1 h-11 min-w-11 shrink-0" onClick={farm.dismissWelcome}>
          {t('farm.welcome.close')}
        </Button>
      </div>
      <div data-testid="welcome-body">
        <p className="mt-1">
          {shedCount === 1
            ? t('farm.welcome.summaryOne', { birds: formatNumber(birds) })
            : t('farm.welcome.summary', { sheds: formatNumber(shedCount), birds: formatNumber(birds) })}
        </p>
        {welcome.showGoal && (
          <div className="mt-3">
            {welcome.limits.length > 0 ? (
              <LimitList limits={welcome.limits} />
            ) : (
              <p className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {t('start.result.goalReached')}
              </p>
            )}
          </div>
        )}
        {land && (
          <div className="mt-3">
            <dl className="space-y-1">
              {needed !== null && (
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-muted-foreground">{t('start.result.landNeeded')}</dt>
                  <dd className="text-right font-semibold">{t('land.screen.squarePlot', { area: landAreaText(needed, t) })}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-muted-foreground">{t('start.result.landAvailable')}</dt>
                <dd className="text-right font-semibold">{landAreaText(land.areaSqm, t)}</dd>
              </div>
            </dl>
            <p className="mt-2 flex items-center gap-2 font-semibold">
              {fits ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />}
              {fits ? t('start.result.landFits') : t('start.result.landNoFit')}
            </p>
          </div>
        )}
        {notes.lengthDefault && <p className="mt-3 text-label-13 text-muted-foreground">{t('start.result.lengthDefault', { max: poultryLimits.plannerMaxShedLength })}</p>}
        {notes.consent && <p className="mt-3">{t('start.result.consent')}</p>}
        {notes.backyard && <p className="mt-3">{t('start.result.backyard')}</p>}
      </div>
    </section>
  );
}
