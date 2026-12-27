import { useMemo, useState } from 'react';
import { ChevronDown, TriangleAlert } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmPart } from '@/lib/farmParts';
import { houseLabel, tightHouses } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { cn } from '@/lib/utils';

interface Warning {
  part: FarmPart;
  short: string;
  words: string;
  action: string;
}

/**
 * What is wrong on the farm itself: sheds that do not fit its land, and every house with too little space a bird. One
 * short line, so that a small phone keeps its picture; it opens to the full words and the way to each part.
 */
export function FarmWarnings({ open, onOpen }: { open: FarmPart | null; onOpen: (part: FarmPart) => void }) {
  const { t } = useI18n();
  const { config, isVisualizerReady } = useFarm();
  const [more, setMore] = useState(false);
  const fit = useMemo(() => (config.land ? fitOnLand(config.land, houseFootprints(config)) : null), [config]);
  const tight = tightHouses(config);
  const sheds = houses(config).reduce((sum, house) => sum + house.shedCount, 0);
  const warnings: Warning[] = [];
  if (isVisualizerReady && fit && !fit.fits)
    warnings.push({ part: 'land', short: t('land.screen.shortUnfit'), words: t('land.screen.unfit', { k: formatNumber(fit.unplaced), n: formatNumber(sheds) }), action: t('land.screen.seeLand') });
  if (isVisualizerReady && tight.length > 0)
    warnings.push({ part: 'space', short: t('land.screen.tight'), words: `${t('land.screen.tightIn', { houses: tight.map((each) => houseLabel(config, each.id, t)).join(', ') })} ${t('land.screen.tightMore')}`, action: t('land.screen.seeSpace') });

  const see = (part: FarmPart) => {
    setMore(false);
    onOpen(part);
    // The keyboard goes on from the part it opened.
    document.getElementById(`part-${part}`)?.focus({ preventScroll: true });
  };
  // On a phone the open part says the same, and needs the room.
  const said = (part: FarmPart) => open === part && 'max-lg:hidden';
  const allSaid = warnings.every((each) => each.part === open);

  return (
    <div data-testid={warnings.length ? 'farm-warnings' : undefined} className="shrink-0">
      {/* Always here, so that a warning is announced when it arrives. */}
      <p role="status" className="sr-only">
        {warnings.map((each) => each.words).join(' ')}
      </p>
      {warnings.length ? (
        <div className={cn('border-t border-warning/50 bg-warning/10 px-3 sm:px-5', allSaid && 'max-lg:hidden')}>
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore(!more)}
            className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left text-copy-14 font-semibold leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="flex min-w-0 flex-1 flex-wrap gap-x-3">
              {warnings.map((each) => (
                <span key={each.part} className={cn('inline-flex min-w-0 items-center gap-1.5', said(each.part))}>
                  <TriangleAlert className="h-4 w-4 shrink-0 text-warning" aria-hidden />
                  {each.short}
                </span>
              ))}
            </span>
            <ChevronDown className={cn('h-5 w-5 shrink-0 text-primary', more && 'rotate-180')} aria-hidden />
          </button>
          {more ? (
            <div className="max-h-[24dvh] overflow-y-auto pb-1">
              {warnings.map((each) => (
                // The whole line is the button: on a small phone a button beside the words would cost too much room.
                <button
                  key={each.part}
                  type="button"
                  onClick={() => see(each.part)}
                  className={cn('block min-h-11 w-full break-words rounded-lg py-1 text-left text-copy-14 leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', said(each.part))}
                >
                  {each.words} <span className="whitespace-nowrap font-semibold text-primary underline underline-offset-2">{each.action}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
