/**
 * The words over the picture for the whole land and for the birds' space. They stand outside the canvas, so a screen
 * reader has them, with the buttons that go on and back.
 */
import { Check, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { Button } from '../../../app/ui/Button';
import { BROILER_SPACE_BY_AGE, plotParts, spaceFigures, spaceWords } from './birdSpace';
import type { AgeChoice, LandViews } from './useLandViews';
import type { ViewScope } from './useLandViews';

const card = 'pointer-events-auto max-h-full w-full max-w-md space-y-2 overflow-y-auto rounded-2xl border border-border bg-card/95 p-3 text-copy-14 leading-snug text-foreground shadow-elevated';

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 font-semibold text-warning">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

export function ViewWords({ land, onLook }: { land: LandViews; onLook: (scope: ViewScope) => void }) {
  const { t } = useI18n();
  const { scope, fit, far, showAll, setShowAll, age, setAge, space } = land;

  const unplaced = fit && fit.unplaced > 0 ? (fit.unplaced === 1 ? t('land.view.unplacedOne') : t('land.view.unplaced', { count: formatNumber(fit.unplaced) })) : null;
  const back = (
    <Button kind="plain" className="px-3 text-copy-15" onClick={() => onLook('shed')}>
      {t('land.view.live.back')}
    </Button>
  );

  let words: ReactNode = null;
  if (scope === 'shed') {
    // Sheds left out must be said in the usual view too, where their place on the land is simply empty.
    words = unplaced ? (
      <div className="pointer-events-auto max-w-md rounded-2xl border border-border bg-card/95 px-3 py-1.5 text-copy-14 leading-snug shadow-soft">
        <Warning>{unplaced}</Warning>
      </div>
    ) : null;
  } else if (scope === 'land' && fit) {
    const parts = plotParts(fit);
    const area = fit.plot.lengthM * fit.plot.widthM;
    const kept = parts?.reserved ? (parts.reserved.x1 - parts.reserved.x0) * (parts.reserved.z1 - parts.reserved.z0) : 0;
    const openOff = !fit.placed.some((shed) => shed.houseId === land.openId && shed.index === 0);
    words = (
      <section aria-label={t('land.view.live.land')} data-testid="land-words" className={card}>
        <h2 className="text-copy-15 font-semibold">{t('land.view.live.land')}</h2>
        <p>{t('land.view.live.used', { used: formatNumber(Math.round(fit.shedSqm)), total: formatNumber(Math.round(area)) })}</p>
        <p>{t('land.view.live.free', { free: formatNumber(Math.max(0, Math.round(area - kept - fit.shedSqm))) })}</p>
        {unplaced ? <Warning>{unplaced}</Warning> : null}
        {fit.shortSqm > 0 ? <p>{t('land.view.live.short', { area: formatNumber(Math.ceil(fit.shortSqm)) })}</p> : null}
        {openOff ? <p>{t('land.view.live.openOff')}</p> : null}
        <div className="flex flex-wrap gap-2">
          {far ? (
            <Button kind="plain" className="px-3 text-copy-15" onClick={() => setShowAll(!showAll)}>
              {t(showAll ? 'land.view.live.seeSheds' : 'land.view.live.seeAll')}
            </Button>
          ) : null}
          {back}
        </div>
      </section>
    );
  } else if (scope === 'space') {
    const { warning, lines } = spaceWords(space, t);
    const ages: AgeChoice[] = space.ages ? ['all', ...BROILER_SPACE_BY_AGE.ages.map((each) => each.fromDay)] : [];
    words = (
      <section aria-label={t('land.view.live.space')} data-testid="space-words" className={card}>
        <h2 className="text-copy-15 font-semibold">{t('land.view.live.space')}</h2>
        {warning ? <Warning>{warning}</Warning> : null}
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        {/* The same figures as the blocks in the picture, which a screen reader cannot see. */}
        <ul className="sr-only">
          {spaceFigures(space, t).map((figure) => (
            <li key={figure.key}>{figure.words}</li>
          ))}
        </ul>
        {ages.length > 0 ? (
          <div role="group" aria-label={t('land.view.live.ages')} className="flex flex-wrap gap-2">
            {ages.map((each) => {
              const band = BROILER_SPACE_BY_AGE.ages.find((one) => one.fromDay === each);
              return (
                <Button key={each} kind="plain" className="px-3 text-copy-14" aria-pressed={age === each} onClick={() => setAge(each)}>
                  {age === each ? <Check className="h-4 w-4" aria-hidden /> : null}
                  {band ? t('land.view.live.age', { from: band.fromDay, to: band.toDay }) : t('land.view.live.allAges')}
                </Button>
              );
            })}
          </div>
        ) : null}
        {back}
      </section>
    );
  }
  if (!words) return null;
  // Above the guide's corner and the line about sheds alike this one, which stand at the bottom of the picture.
  return <div className="pointer-events-none absolute inset-x-3 bottom-16 z-10 flex max-h-[45%] justify-center">{words}</div>;
}
