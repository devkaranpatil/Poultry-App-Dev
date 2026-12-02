import { useId } from 'react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { LimitList } from '@/components/start/result/PlanCards';
import { Button } from '@/components/ui/button';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import poultryLimits from '../../../shared/poultry-limits.json';

/** The greeting over the 3D model on the guest farm: what was suggested, how it met the goal and the land. Close hides it for good. */
export function WelcomeNote() {
  const { t } = useI18n();
  const farm = useFarm();
  const id = useId();
  const welcome = farm.welcome;
  if (!welcome) return null;
  const { notes, land } = welcome;
  return (
    <section
      aria-labelledby={id}
      className="absolute inset-x-3 top-3 z-10 mx-auto flex max-h-[calc(100%-1.5rem)] max-w-md flex-col rounded-card border border-border bg-card/95 p-4 text-[15px] shadow-lg"
    >
      <div className="flex shrink-0 items-start justify-between gap-2">
        <h2 id={id} className="font-display text-lg font-extrabold">
          {t('farm.welcome.title')}
        </h2>
        <Button type="button" variant="outline" className="-mr-1 -mt-1 h-11 min-w-11 shrink-0" onClick={farm.dismissWelcome}>
          {t('farm.welcome.close')}
        </Button>
      </div>
      <div data-testid="welcome-body" className="min-h-0 overflow-y-auto">
        <p className="mt-1">{t('farm.welcome.summary', { sheds: formatNumber(welcome.shedCount), birds: formatNumber(welcome.birds) })}</p>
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
          <p className="mt-3 flex items-center gap-2 font-semibold">
            {land.fits ? <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" /> : <XCircle className="h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />}
            {land.fits ? t('start.result.landFits') : t('start.result.landNoFit')}
          </p>
        )}
        {notes.lengthDefault && <p className="mt-3 text-[13px] text-muted-foreground">{t('start.result.lengthDefault', { max: poultryLimits.plannerMaxShedLength })}</p>}
        {notes.consent && <p className="mt-3">{t('start.result.consent')}</p>}
        {notes.backyard && <p className="mt-3">{t('start.result.backyard')}</p>}
      </div>
    </section>
  );
}
