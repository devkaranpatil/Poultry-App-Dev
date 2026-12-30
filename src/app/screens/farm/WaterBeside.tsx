import { Link } from 'react-router-dom';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { CROPS, cropWater, dripHelp, pumpHours } from '@/lib/cropPlan';
import { formatNumber } from '@/lib/format';
import { LAND_RANGES, areaTotal } from '@/lib/houseRules';
import { sourceById } from '@/lib/poultrySources';
import type { FarmLand, LandPart } from '@/types/land';
import cropNorms from '../../../../shared/crop-norms.json';
import poultryNorms from '../../../../shared/poultry-norms.json';
import { Button } from '../../ui/Button';
import { SourceNote, VerifyMark } from '../../ui/Marks';
import { TypedField } from './TypedField';
import { birdsWater } from './farmGround';
import { typedNumber } from './typedNumber';
import { SAME, type Verdict } from './useDraft';

const cropSource = (id: keyof typeof cropNorms.sources) => ({ id, ...cropNorms.sources[id] });
const HELP = cropNorms.dripHelp;

/**
 * Help for drip and sprinklers. The share depends on who the farmer is, so both are said and neither is chosen; on
 * leased ground it needs a long enough lease, asked for before any share is shown.
 */
function DripHelp({ land, areaSqm }: { land: FarmLand; areaSqm: number }) {
  const { t } = useI18n();
  const base = useFarmBase();
  const leases = (land.parts ?? []).filter((part): part is Extract<LandPart, { kind: 'lease' }> => part.kind === 'lease');
  const blocked = leases.map((part) => dripHelp({ small: true, areaSqm, lease: { years: part.leaseYears } })?.blockedBy ?? null);
  const unknown = blocked.includes('lease-unknown');
  const short = blocked.includes('lease');
  const long = blocked.includes(null);
  // Bought ground is the farmer's own.
  const own = land.areaSqm - areaTotal(leases) >= 1;
  const years = { years: HELP.minLeaseYears };
  // Which ground the shares are for, when not all of it.
  const where = !leases.length ? null : own && long ? t('land.beside.dripWhereBoth', years) : own ? t('land.beside.dripOwn') : long && short ? t('land.beside.dripWhereLong', years) : null;
  const share = t('land.beside.dripShare', {
    small: formatNumber(dripHelp({ small: true, areaSqm })?.percent ?? 0),
    other: formatNumber(dripHelp({ small: false, areaSqm })?.percent ?? 0),
    hectares: formatNumber(HELP.maxSqm / 10000),
  });
  return (
    <section aria-labelledby="drip-title" data-testid="drip-help" className="space-y-2">
      <h4 id="drip-title" className="text-copy-17 font-bold">
        {t('land.beside.dripTitle')}
      </h4>
      {unknown ? (
        <>
          <p className="text-copy-16">{t('land.beside.dripAsk')}</p>
          <Button asChild kind="quiet" className="-ml-5">
            <Link to={`${base}/money/cost`}>{t('land.beside.costLink')}</Link>
          </Button>
        </>
      ) : (
        <>
          {leases.length > 0 ? (
            <p className="text-copy-16">
              {t('land.beside.dripLease', years)} {HELP.minLeaseYearsVerify ? <VerifyMark /> : null}
            </p>
          ) : null}
          {own || long ? (
            <p className="text-copy-16">
              {where ? `${where} ${share}` : share} {leases.length === 0 ? <VerifyMark /> : null}
            </p>
          ) : null}
          <p className="text-copy-16">{t('land.beside.dripAgain', { years: HELP.notAgainForYears })}</p>
          <SourceNote source={cropSource('pdmc-2023')} />
        </>
      )}
    </section>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-border py-1.5">
      <dt className="min-w-0 text-copy-15">{label}</dt>
      <dd className="shrink-0 text-copy-17 font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

/** What the birds and the crops drink together, how long the pump must run for it, and help to water with less. */
export function WaterBeside() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const { land } = config;
  if (!land) return null;
  const birds = birdsWater(config);
  const planted = (land.uses ?? []).filter((use) => use.kind === 'crop');
  const waters = planted.map((use) => cropWater(use));
  const crops = waters.reduce((sum, water) => sum + (water?.litresPerDay ?? 0), 0);
  const counted = waters.some(Boolean);
  const litres = (value: number) => t('farm.need.litres', { value: formatNumber(Math.round(value)) });
  const perHour = land.waterLitresPerHour;
  const hours = (daily: number) => (perHour === undefined ? null : pumpHours(daily, perHour));
  const usual = hours(birds.usual + crops);
  const hot = hours(birds.hot + crops);
  // To one place, rounded up: 24.01 hours is not said to be 24.
  const said = (value: number) => {
    const n = Math.ceil(value * 10 - 1e-9) / 10;
    return t(n === 1 ? 'land.beside.hourOne' : 'land.beside.hourMany', { n: formatNumber(n) });
  };

  const judge = (text: string): Verdict => {
    const value = text.trim() === '' ? null : (typedNumber(text) ?? NaN);
    if (value === (perHour ?? null)) return SAME;
    const { min, max } = LAND_RANGES.waterLitresPerHour;
    if (value !== null && !(value >= min && value <= max)) return { kind: 'refused', words: t('land.beside.pumpBad') };
    return { kind: 'change', actions: [{ action: 'landWater', to: value }], offer: t('land.beside.apply', { n: text.trim() }) };
  };

  return (
    <section aria-labelledby="water-beside-title" className="space-y-3 border-t border-border pt-3">
      <h3 id="water-beside-title" className="font-display text-xl font-bold">
        {t('land.beside.waterTitle')}
      </h3>
      <dl data-testid="water-together">
        <Line label={t('land.beside.birdsDay')} value={litres(birds.usual)} />
        <Line label={t('land.beside.birdsHot')} value={litres(birds.hot)} />
        {counted ? <Line label={t('land.beside.cropsDay')} value={litres(crops)} /> : null}
        <Line label={t('land.beside.together')} value={litres(birds.usual + crops)} />
        <Line label={t('land.beside.togetherHot')} value={litres(birds.hot + crops)} />
      </dl>
      {planted.length === 0 ? <p className="text-copy-15">{t('land.beside.noCrops')}</p> : waters.some((water) => !water) ? <p className="text-copy-15">{t('land.beside.noCropChosen')}</p> : null}
      {counted ? <p className="text-copy-14 leading-relaxed text-muted-foreground">{t('land.beside.rain')}</p> : null}
      {waters.some((water) => water?.noFigureForMethod) ? <p className="text-copy-15">{t('land.beside.method')}</p> : null}
      <TypedField
        id="land-water"
        label={t('land.beside.pump')}
        shown={perHour === undefined ? '' : perHour.toLocaleString('en-IN')}
        judge={judge}
        apply={(actions) => act(actions).ok}
        hint={perHour === undefined ? t('land.beside.pumpHint') : undefined}
      />
      <div data-testid="pump-hours" role="status" className="space-y-1 text-copy-16">
        {usual !== null && hot !== null ? (
          <>
            <p className="font-semibold">{t('land.beside.hours', { hours: said(usual), hot: said(hot) })}</p>
            {usual > 24 ? <p className="font-semibold text-destructive">{t('land.beside.over')}</p> : hot > 24 ? <p className="font-semibold text-destructive">{t('land.beside.overHot')}</p> : null}
          </>
        ) : null}
      </div>
      <SourceNote what={t('land.beside.sourceBirds')} source={sourceById(poultryNorms.care.water[config.birdType].source)!} />
      {counted ? <SourceNote what={t('land.beside.sourceCrops')} source={cropSource(CROPS[0].source as 'tnau-water')} /> : null}
      {planted.length > 0 ? <DripHelp land={land} areaSqm={planted.reduce((sum, use) => sum + use.areaSqm, 0)} /> : null}
    </section>
  );
}
