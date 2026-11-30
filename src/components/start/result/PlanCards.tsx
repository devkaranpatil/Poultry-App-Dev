import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { Money } from '@/components/system/Display';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import norms from '../../../../shared/poultry-norms.json';
import poultryLimits from '../../../../shared/poultry-limits.json';
import { optionKey } from '@/types/farm';
import type { ClimateQuantities, PlanLimit, PlanSummary } from '@/types/plan';
import { landAreaText, limitMessage } from './limitText';
import { ShedSketch } from './ShedSketch';

function Card({ title, testId, children }: { title: string; testId: string; children: ReactNode }) {
  return (
    <section className="surface p-5" aria-label={title} data-testid={testId}>
      <h2 className="font-display text-lg font-extrabold">{title}</h2>
      <div className="mt-3 space-y-2 text-[15px]">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-semibold">{children}</dd>
    </div>
  );
}

export function LimitList({ limits }: { limits: PlanLimit[] }) {
  const { t } = useI18n();
  return (
    <ul className="space-y-2">
      {limits.map((limit, i) => (
        <li key={`${limit.code}-${i}`} className="flex gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />
          <span>{limitMessage(limit, t)}</span>
        </li>
      ))}
    </ul>
  );
}

/** The cards of spec section 5. Land shows only when land was given; Goal only when a goal was given. */
export function PlanCards({ plan, goal, showGoal }: { plan: PlanSummary; goal: { reached: boolean; limits: PlanLimit[] }; showGoal: boolean }) {
  const { t } = useI18n();
  const climate = plan.sections.find((s) => s.id === 'climate')?.quantities as ClimateQuantities | undefined;
  const loss = plan.monthlyProfitInr < 0;
  const sources = (norms as unknown as { sources: Record<string, { verified: boolean }> }).sources;
  const orientationUnverified = climate ? sources[climate.orientationSource]?.verified === false : false;

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <Card title={t('start.result.sheds')} testId="result-sheds">
        <ShedSketch count={plan.shedCount} length={plan.shed.length} width={plan.shed.width} />
        <dl className="space-y-2">
          <Row label={t('start.result.shedCount')}>{formatNumber(plan.shedCount)}</Row>
          <Row label={t('start.result.shedSize')}>{t('start.result.shedSizeValue', { length: formatNumber(plan.shed.length), width: formatNumber(plan.shed.width) })}</Row>
          <Row label={t('start.result.floorArea')}>{t('start.result.sqm', { value: formatNumber(Math.round(plan.floorAreaSqm)) })}</Row>
          <Row label={t('start.result.shedType')}>{t(optionKey('housing', plan.housingSystem))}</Row>
        </dl>
        {plan.shedLengthSource === 'planner-default' && plan.shedCount > 1 && (
          <p className="text-[13px] text-muted-foreground">{t('start.result.lengthDefault', { max: poultryLimits.plannerMaxShedLength })}</p>
        )}
      </Card>

      <Card title={t('start.result.birds')} testId="result-birds">
        <dl className="space-y-2">
          <Row label={t('start.result.birdsPerShed')}>{formatNumber(plan.birdsPerShed)}</Row>
          <Row label={t('start.result.birdsTotal')}>{formatNumber(plan.birds)}</Row>
          {plan.product === 'eggs' && plan.cycleMonths !== null ? (
            <Row label={t('start.result.flockCycle')}>{t('start.result.flockCycleValue', { months: formatNumber(plan.cycleMonths) })}</Row>
          ) : (
            <Row label={t('start.result.batches')}>{formatNumber(plan.batchesPerYear)}</Row>
          )}
        </dl>
      </Card>

      {plan.land && (
        <Card title={t('start.result.land')} testId="result-land">
          <dl className="space-y-2">
            <Row label={t('start.result.landNeeded')}>{landAreaText(plan.footprint.areaSqm, t)}</Row>
            <Row label={t('start.result.landAvailable')}>{landAreaText(plan.land.availableSqm, t)}</Row>
          </dl>
          <p className="flex items-center gap-2 font-semibold">
            {plan.land.fits ? <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" /> : <XCircle className="h-4 w-4 text-destructive" aria-hidden="true" />}
            {plan.land.fits ? t('start.result.landFits') : t('start.result.landNoFit')}
          </p>
        </Card>
      )}

      {climate && (
        <Card title={t('start.result.climate')} testId="result-climate">
          <p>
            {climate.hotMonths.length > 0
              ? t('start.result.hotMonths', { months: climate.hotMonths.map((m) => t(`month.${m}`)).join(', ') })
              : t('start.result.noHotMonths')}
          </p>
          {climate.basis === 'state' && <p className="text-[13px] text-muted-foreground">{t('start.result.stateAverage')}</p>}
          <p>
            {climate.orientation === 'north-south' ? t('start.result.orientNorthSouth') : t('start.result.orientEastWest')}
            {orientationUnverified && <span className="text-muted-foreground"> ({t('farm.unverified')})</span>}
          </p>
        </Card>
      )}

      <Card title={t('start.result.money')} testId="result-money">
        <dl className="space-y-2">
          <Row label={t('start.result.projectCost')}>
            <Money value={plan.projectCostInr} />
          </Row>
          <Row label={t('start.result.ownMoney')}>
            <Money value={plan.ownMoneyInr} />
          </Row>
          <Row label={loss ? t('start.result.monthlyLoss') : t('start.result.monthlyProfit')}>
            <span className={loss ? 'text-destructive' : undefined}>
              <Money value={Math.abs(plan.monthlyProfitInr)} />
            </span>
          </Row>
          <Row label={t('start.result.payback')}>
            {plan.paybackYears === null ? t('start.result.never') : t('start.result.years', { years: formatNumber(plan.paybackYears) })}
          </Row>
        </dl>
        <p className="text-[13px] text-muted-foreground">{t('start.result.profitNote')}</p>
      </Card>

      {showGoal && (
        <Card title={t('start.result.goal')} testId="result-goal">
          {goal.limits.length === 0 ? (
            <p className="flex items-center gap-2 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-primary" aria-hidden="true" />
              {t('start.result.goalReached')}
            </p>
          ) : (
            <LimitList limits={goal.limits} />
          )}
        </Card>
      )}

      {(plan.consentRequired || plan.housingSystem === 'backyard') && (
        <div className="space-y-2 md:col-span-2">
          {plan.consentRequired && <p className="rounded-card border border-border bg-card p-4 text-[15px]">{t('start.result.consent')}</p>}
          {plan.housingSystem === 'backyard' && <p className="rounded-card border border-border bg-card p-4 text-[15px]">{t('start.result.backyard')}</p>}
        </div>
      )}
    </div>
  );
}
