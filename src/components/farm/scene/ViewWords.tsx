/**
 * The words over the picture for the whole land and for the birds' space. They stand outside the canvas, so a screen
 * reader has them, with the buttons that go on and back.
 */
import { Check, TriangleAlert, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { Button } from '../../../app/ui/Button';
import { BROILER_SPACE_BY_AGE, plotParts, spaceFigures, spaceWords } from './birdSpace';
import type { AgeChoice, LandViews, ViewScope } from './useLandViews';

function Warning({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 font-semibold text-warning">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

interface CardProps {
  title: string;
  testId: string;
  /** On a phone the card is a short bar, with the rest behind "Details"; a screen reader has all of it either way. */
  phone: boolean;
  /** Always on show. */
  lead: ReactNode;
  /** Words only: they stay readable while folded away. */
  words: ReactNode;
  /** Buttons that belong to the words, gone while folded: nothing hidden may take the keyboard. */
  choices?: ReactNode;
  actions?: ReactNode;
  onBack: () => void;
}

function Card({ title, testId, phone, lead, words, choices, actions, onBack }: CardProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rest = useId();
  const shown = !phone || open;
  return (
    <section
      aria-label={title}
      data-testid={testId}
      className="pointer-events-auto max-h-full w-full space-y-2 overflow-y-auto rounded-2xl border border-border bg-card/95 p-3 text-copy-14 leading-snug text-foreground shadow-elevated"
    >
      <div className="flex items-center gap-2">
        {/* On a phone the way to the whole plot takes the title's place: the card must stay low. */}
        <h2 className={phone && actions ? 'sr-only' : 'min-w-0 flex-1 text-copy-15 font-semibold'}>{title}</h2>
        {phone && actions ? <div className="min-w-0 flex-1">{actions}</div> : null}
        {phone ? (
          <Button kind="plain" className="px-3 text-copy-14" aria-expanded={open} aria-controls={rest} onClick={() => setOpen(!open)}>
            {t(open ? 'land.view.live.less' : 'land.view.live.more')}
          </Button>
        ) : null}
        <Button kind="plain" className="min-w-11 px-0" aria-label={t('land.view.live.back')} title={t('land.view.live.back')} onClick={onBack}>
          <X aria-hidden />
        </Button>
      </div>
      {lead}
      <div id={rest} className={shown ? 'space-y-2' : 'sr-only'}>
        {words}
      </div>
      {shown ? choices : null}
      {phone ? null : actions}
    </section>
  );
}

export function ViewWords({ land, onLook }: { land: LandViews; onLook: (scope: ViewScope) => void }) {
  const { t } = useI18n();
  const { scope, fit, far, showAll, setShowAll, age, setAge, space, phone } = land;

  const unplaced = fit && fit.unplaced > 0 ? (fit.unplaced === 1 ? t('land.view.unplacedOne') : t('land.view.unplaced', { count: formatNumber(fit.unplaced) })) : null;
  const back = () => onLook('shed');

  if (scope === 'shed') {
    // Sheds left out must be said in the usual view too, where their place on the land is simply empty.
    return unplaced ? (
      <div className="pointer-events-none absolute inset-x-3 bottom-20 z-10 flex justify-center">
        <div className="pointer-events-auto max-w-md rounded-2xl border border-border bg-card/95 px-3 py-1.5 text-copy-14 leading-snug shadow-soft">
          <Warning>{unplaced}</Warning>
        </div>
      </div>
    ) : null;
  }
  // On a phone above the guide's corner and the line about sheds alike this one; on a wider screen a column at the left.
  const place = phone ? 'inset-x-3 bottom-20 max-h-[60%] items-end' : 'bottom-16 left-3 top-32 w-72 items-start';
  let card: ReactNode = null;
  if (scope === 'land' && fit) {
    const parts = plotParts(fit);
    const area = fit.plot.lengthM * fit.plot.widthM;
    const kept = parts?.reserved ? (parts.reserved.x1 - parts.reserved.x0) * (parts.reserved.z1 - parts.reserved.z0) : 0;
    const openOff = !fit.placed.some((shed) => shed.houseId === land.openId && shed.index === 0);
    card = (
      <Card
        key="land"
        title={t('land.view.live.land')}
        testId="land-words"
        phone={phone}
        onBack={back}
        lead={unplaced ? <Warning>{unplaced}</Warning> : null}
        words={
          <>
            <p>{t('land.view.live.used', { used: formatNumber(Math.round(fit.shedSqm)), total: formatNumber(Math.round(area)) })}</p>
            <p>{t('land.view.live.free', { free: formatNumber(Math.max(0, Math.round(area - kept - fit.shedSqm))) })}</p>
            {fit.shortSqm > 0 ? <p>{t('land.view.live.short', { area: formatNumber(Math.ceil(fit.shortSqm)) })}</p> : null}
            {openOff ? <p>{t('land.view.live.openOff')}</p> : null}
          </>
        }
        actions={
          far ? (
            <Button kind="plain" className="w-full px-3 text-copy-15" onClick={() => setShowAll(!showAll)}>
              {t(showAll ? 'land.view.live.seeSheds' : 'land.view.live.seeAll')}
            </Button>
          ) : null
        }
      />
    );
  } else if (scope === 'space') {
    const { warning, lines } = spaceWords(space, t);
    const ages: AgeChoice[] = space.ages ? ['all', ...BROILER_SPACE_BY_AGE.ages.map((each) => each.fromDay)] : [];
    card = (
      <Card
        key="space"
        title={t('land.view.live.space')}
        testId="space-words"
        phone={phone}
        onBack={back}
        lead={warning ? <Warning>{warning}</Warning> : null}
        words={
          <>
            {lines.map((line) => (
              <p key={line}>{line}</p>
            ))}
            {/* The same figures as the blocks in the picture, which a screen reader cannot see. */}
            <ul className="sr-only">
              {spaceFigures(space, t).map((figure) => (
                <li key={figure.key}>{figure.words}</li>
              ))}
            </ul>
          </>
        }
        choices={
          ages.length > 0 ? (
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
          ) : null
        }
      />
    );
  }
  return card ? <div className={`pointer-events-none absolute z-10 flex ${place}`}>{card}</div> : null;
}
