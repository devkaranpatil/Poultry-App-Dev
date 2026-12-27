import { useMemo } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmPart } from '@/lib/farmParts';
import { houseLabel, tightHouses } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { fitOnLand } from '@/lib/landFit';
import { houseFootprints, houses } from '@/lib/shedGroups';
import { cn } from '@/lib/utils';

/** What is wrong on the farm itself: sheds that do not fit its land, and every house with too little space a bird. */
export function FarmWarnings({ open, onOpen }: { open: FarmPart | null; onOpen: (part: FarmPart) => void }) {
  const { t } = useI18n();
  const { config, isVisualizerReady } = useFarm();
  const fit = useMemo(() => (config.land ? fitOnLand(config.land, houseFootprints(config)) : null), [config]);
  const tight = tightHouses(config);
  if (!isVisualizerReady || (tight.length === 0 && (!fit || fit.fits))) return null;
  const see = (part: FarmPart) => {
    onOpen(part);
    // The keyboard goes on from the part it opened.
    document.getElementById(`part-${part}`)?.focus({ preventScroll: true });
  };
  // The whole line is the button: on a small phone a button beside the words would cost the picture too much room.
  const line = (part: FarmPart, words: string, action: string) => (
    <button
      type="button"
      onClick={() => see(part)}
      // On a phone the open part says the same, and needs the room.
      className={cn('flex min-h-11 w-full items-start gap-2 rounded-lg py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring', open === part && 'max-lg:hidden')}
    >
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden />
      <span className="min-w-0 flex-1 break-words text-copy-14 leading-snug">
        {words} <span className="whitespace-nowrap font-semibold text-primary underline underline-offset-2">{action}</span>
      </span>
    </button>
  );
  const sheds = houses(config).reduce((sum, house) => sum + house.shedCount, 0);
  return (
    <div data-testid="farm-warnings" role="status" className="max-h-[24dvh] shrink-0 overflow-y-auto border-t border-warning/50 bg-warning/10 px-3 py-0.5 sm:px-5">
      {fit && !fit.fits ? line('land', t('land.screen.unfit', { k: formatNumber(fit.unplaced), n: formatNumber(sheds) }), t('land.screen.seeLand')) : null}
      {tight.length > 0
        ? line('space', `${t('land.screen.tightIn', { houses: tight.map((each) => houseLabel(config, each.id, t)).join(', ') })} ${t('land.screen.tightMore')}`, t('land.screen.seeSpace'))
        : null}
    </div>
  );
}
