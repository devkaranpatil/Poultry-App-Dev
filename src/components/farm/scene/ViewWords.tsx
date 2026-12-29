/**
 * The words over the picture for the whole land and for the birds' space. They stand outside the canvas, so a screen
 * reader has them, with the buttons that go on and back.
 */
import { Check, TriangleAlert, X } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useI18n } from '@/context/I18nContext';
import { cn } from '@/lib/utils';
import { areaWords } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { Button } from '../../../app/ui/Button';
import { BROILER_SPACE_BY_AGE, plotParts, spaceFigures, spaceWords } from './birdSpace';
import type { SceneAlerts } from './alertSpots';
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
  /** The land's key has its button at the bottom of the picture: a phone's open card ends above it. */
  keyed?: boolean;
  /** Always on show. */
  lead: ReactNode;
  /** Words only: they stay readable while folded away. */
  words: ReactNode;
  /** Buttons that belong to the words, gone while folded: nothing hidden may take the keyboard. */
  choices?: ReactNode;
  actions?: ReactNode;
  /** A phone's list of the houses by their numbers: buttons when open, words to a screen reader when folded. */
  items?: Array<{ key: string; words: string; onOpen: () => void }>;
  onBack: () => void;
}

function Card({ title, testId, phone, keyed = false, lead, words, choices, actions, items, onBack }: CardProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const rest = useId();
  const shown = !phone || open;
  // A phone's folded card is its buttons, under the ones over the picture, so that the middle and the bottom stay free.
  // Opened, it lies over the picture; over all of a short one, where there is no room between.
  const place = !phone
    ? 'bottom-16 left-3 top-32 w-72 items-start'
    : open
      ? cn('inset-x-3 top-[4.25rem] items-start [@container(max-height:360px)]:inset-1', keyed ? 'bottom-28' : 'bottom-20')
      : 'right-3 top-[4.25rem] items-start';
  const folded = phone && !open;
  const card = (
    <section
      aria-label={title}
      data-testid={testId}
      className={cn(
        'pointer-events-auto max-h-full space-y-2 overflow-y-auto rounded-2xl border border-border bg-card/95 text-copy-14 leading-snug text-foreground shadow-elevated',
        folded ? 'p-1.5' : 'w-full p-3'
      )}
    >
      <div className="flex items-center justify-end gap-2">
        <h2 className={folded ? 'sr-only' : 'min-w-0 flex-1 text-copy-15 font-semibold'}>{title}</h2>
        {phone ? (
          <Button kind="plain" className="px-3 text-copy-14" aria-expanded={open} aria-controls={rest} onClick={() => setOpen(!open)}>
            {t(open ? 'land.view.live.less' : 'land.view.live.more')}
          </Button>
        ) : null}
        <Button kind="plain" className="min-w-11 px-0" aria-label={t('land.view.live.back')} title={t('land.view.live.back')} onClick={onBack}>
          <X aria-hidden />
        </Button>
      </div>
      {phone && actions ? <div className="flex justify-end">{actions}</div> : null}
      {lead ? <div className={cn(folded && 'sr-only')}>{lead}</div> : null}
      <div id={rest} className={shown ? 'space-y-2' : 'sr-only'}>
        {words}
        {items && !shown ? (
          <ul>
            {items.map((item) => (
              <li key={item.key}>{item.words}</li>
            ))}
          </ul>
        ) : null}
      </div>
      {shown && items ? (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.key}>
              <Button kind="plain" className="w-full justify-start px-3 text-left text-copy-14" onClick={item.onOpen}>
                {item.words}
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {shown ? choices : null}
      {phone ? null : actions}
    </section>
  );
  // The wrapper is measured by the card, for a short picture.
  return (
    <div className={cn('pointer-events-none absolute inset-0 z-10 [container-type:size]', phone && open && 'z-50')}>
      <div className={cn('absolute flex', place)}>{card}</div>
    </div>
  );
}

interface ViewWordsProps {
  land: LandViews;
  onLook: (scope: ViewScope) => void;
  onOpenHouse?: (id: string) => void;
  alerts?: SceneAlerts;
}

export function ViewWords({ land, onLook, onOpenHouse, alerts }: ViewWordsProps) {
  const { t } = useI18n();
  const { scope, fit, far, showAll, setShowAll, age, setAge, space, phone } = land;

  const unplaced = fit && fit.unplaced > 0 ? (fit.unplaced === 1 ? t('land.view.unplacedOne') : t('land.view.unplaced', { count: formatNumber(fit.unplaced) })) : null;
  const back = () => {
    onLook('shed');
    // The card goes, and the keyboard would be left nowhere: to the button the view was chosen from.
    document.querySelector<HTMLElement>('[data-testid="view-menu"]')?.focus();
  };

  // In the usual view the screen says under the picture what does not fit (FarmWarnings).
  if (scope === 'shed') return null;
  let card: ReactNode = null;
  if (scope === 'land' && fit) {
    const parts = plotParts(fit);
    const area = fit.plot.lengthM * fit.plot.widthM;
    const kept = parts?.reserved ? (parts.reserved.x1 - parts.reserved.x0) * (parts.reserved.z1 - parts.reserved.z0) : 0;
    const openOff = !fit.placed.some((shed) => shed.houseId === land.openId && shed.index === 0);
    // One true sentence: the open shed is drawn even when it has no place, so "not drawn" is not said of it.
    const left = openOff && fit.unplaced > 0 ? (fit.unplaced === 1 ? t('land.view.live.openOff') : t('land.view.live.openOffMore', { count: formatNumber(fit.unplaced) })) : unplaced;
    const hidden = land.houses.flatMap((house) => {
      const mark = alerts?.byHouse.get(house.id);
      const drawn = house.id === land.openId || fit.placed.some((shed) => shed.houseId === house.id);
      return mark && !drawn ? [t('land.view.live.hiddenWork', { house: house.name, count: mark.count })] : [];
    });
    // A phone's picture has numbers and no metres: what they stood for is said here.
    const items =
      phone && onOpenHouse
        ? land.houses.map((house, i) => {
            const count = fit.placed.filter((shed) => shed.houseId === house.id).length;
            const sheds = count === 0 ? t('land.view.notPlaced') : count === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: formatNumber(count) });
            return { key: house.id, words: `${i + 1}. ${house.name}, ${sheds}`, onOpen: () => onOpenHouse(house.id) };
          })
        : undefined;
    const edge = { n: formatNumber(fit.edgeM) };
    card = (
      <Card
        key="land"
        title={t('land.view.live.land')}
        testId="land-words"
        phone={phone}
        keyed={land.keyed}
        onBack={back}
        // A phone has this line under the picture already; a screen reader still gets it with the rest.
        lead={left ? phone ? <div className="sr-only"><Warning>{left}</Warning></div> : <Warning>{left}</Warning> : null}
        items={items}
        words={
          <>
            <p>{t('land.view.live.used', { used: formatNumber(Math.round(fit.shedSqm)), total: formatNumber(Math.round(area)) })}</p>
            <p>{t('land.view.live.free', { free: formatNumber(Math.max(0, Math.round(area - kept - fit.shedSqm))) })}</p>
            {land.shortage?.missing ? <p>{t('land.view.live.short', { area: areaWords(land.shortage.missing, t) })}</p> : null}
            {land.shortage?.shape ? <p>{t('land.cost.shortShape')}</p> : null}
            {hidden.map((line) => (
              <p key={line}>{line}</p>
            ))}
            {phone ? (
              <>
                <p>{t('land.view.size', { length: formatNumber(Math.max(fit.plot.lengthM, fit.plot.widthM)), width: formatNumber(Math.min(fit.plot.lengthM, fit.plot.widthM)) })}</p>
                {fit.plot.assumedSquare ? <p>{t('land.view.square')}</p> : null}
                {parts?.takenBy ? (
                  <p>{t(parts.takenBy === 'reserved' ? 'land.view.reservedAll' : 'land.view.edgeAll', edge)}</p>
                ) : fit.edgeM > 0 ? (
                  <p>{t(parts?.reserved ? 'land.view.edgeLineBoth' : 'land.view.edgeLine', edge)}</p>
                ) : null}
                {parts?.reserved ? <p>{t('land.view.reservedLine', { area: formatNumber(Math.round(kept)) })}</p> : null}
              </>
            ) : null}
          </>
        }
        actions={
          far ? (
            <Button kind="plain" className={cn('px-3 text-copy-15', !phone && 'w-full')} onClick={() => setShowAll(!showAll)}>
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
  return card;
}
