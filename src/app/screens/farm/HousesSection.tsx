import { useEffect, useRef, useState, type RefObject } from 'react';
import { Trash2 } from 'lucide-react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import type { FarmAction } from '@/lib/farmActions';
import { houseTitle } from '@/lib/farmLand';
import { formatNumber } from '@/lib/format';
import { MAX_HOUSES, MAX_HOUSE_NAME } from '@/lib/houseRules';
import { sourceById } from '@/lib/poultrySources';
import { houses } from '@/lib/shedGroups';
import { cn } from '@/lib/utils';
import { BIRD_OPTIONS, optionKey } from '@/types/farm';
import { Button } from '../../ui/Button';
import { SourceNote } from '../../ui/Marks';
import { TextEntry } from './TextEntry';
import { useTyped } from './useTyped';

/**
 * The farmer's own name for the open house; an emptied field takes the name away. What is typed stays with that house,
 * also when another opens while the field has the focus (by voice): `openNow` is the house open by then.
 */
function HouseName({ openNow }: { openNow: RefObject<string> }) {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const n = houses(config).findIndex((house) => house.open) + 1;
  const name = useTyped(config.name ?? '', (text) => {
    const rename: FarmAction = { action: 'houseName', to: text };
    const open = openNow.current!;
    act(open === config.id ? [rename] : [{ action: 'openHouse', to: config.id }, rename, { action: 'openHouse', to: open }]);
  });
  return <TextEntry id="house-name" label={t('land.screen.nameOf', { n })} draft={name.draft} onType={name.type} onDone={name.finish} maxLength={MAX_HOUSE_NAME} />;
}

/** The houses of the farm: open, name, take away, and one more, for any bird. A house is known by its id. */
export function HousesSection() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  const list = houses(config);
  const several = list.length > 1;
  const renumbers = new Set(list.map((house) => house.birdType)).size < list.length;
  const openNow = useRef(config.id);
  openNow.current = config.id;
  const houseIds = list.map((house) => house.id).join();
  // What was done, said while the houses are as it left them and the same one is open: after Undo it is no longer so.
  const [done, setDone] = useState({ words: '', houses: '', open: '' });
  const said = done.houses === houseIds && done.open === config.id ? done.words : '';
  const box = useRef<HTMLElement>(null);
  // The house whose button the keyboard goes to once the list has been drawn again.
  const focusOn = useRef<string | null>(null);
  useEffect(() => {
    const id = focusOn.current;
    if (id === null) return;
    focusOn.current = null;
    const button = box.current?.querySelector<HTMLElement>(`[data-house="${id}"]`);
    (button ?? document.getElementById('add-house'))?.focus();
  });
  const source = sourceById('dahd-biosecurity-general-2015');

  const change = (action: FarmAction, words: string) => {
    const result = act([action]);
    if (!result.ok) return;
    focusOn.current = result.farm.config.id;
    setDone({ words, houses: houses(result.farm.config).map((house) => house.id).join(), open: result.farm.config.id });
  };

  return (
    <section ref={box} data-testid="houses" className="space-y-3 border-t border-border pt-4">
      {several ? (
        <>
          <h3 className="font-display text-xl font-bold">{t('land.screen.houses')}</h3>
          <ul className="space-y-2">
            {list.map((house, i) => (
              <li key={house.id} className="flex items-stretch gap-2">
                <button
                  type="button"
                  data-house={house.id}
                  aria-pressed={house.open}
                  onClick={() => act([{ action: 'openHouse', to: house.id }])}
                  className={cn(
                    'min-h-12 min-w-0 flex-1 rounded-xl border-2 px-3 py-1.5 text-left leading-tight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    house.open ? 'border-primary bg-accent' : 'border-border bg-card hover:border-primary/50'
                  )}
                >
                  <span className="block break-words text-copy-16 font-semibold">{house.name ? `${i + 1}. ${house.name}` : t('land.screen.house', { n: i + 1 })}</span>
                  <span className="block text-copy-14 text-muted-foreground">
                    {[t(optionKey('bird', house.birdType)), house.shedCount === 1 ? t('groups.shedsOne') : t('groups.sheds', { count: formatNumber(house.shedCount) }), t('land.screen.birds', { n: formatNumber(house.birds) })].join(' · ')}
                  </span>
                  {house.open ? <span className="block text-copy-14 font-semibold text-primary">{t('land.view.open')}</span> : null}
                </button>
                <Button
                  kind="plain"
                  shape="icon"
                  className="h-auto shrink-0"
                  aria-label={t('land.screen.remove', { house: houseTitle(config, house.id, t) })}
                  onClick={() => change({ action: 'removeHouse', to: house.id }, t('land.screen.removed'))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </li>
            ))}
          </ul>
          {renumbers ? <p className="text-copy-14 leading-snug text-muted-foreground">{t('land.screen.renumber')}</p> : null}
        </>
      ) : null}
      {several || config.name ? <HouseName key={config.id} openNow={openNow} /> : null}
      <p role="status" className={said ? 'text-copy-15 font-semibold' : 'sr-only'}>
        {said}
      </p>
      <div id="add-house" tabIndex={-1} role="group" aria-label={t('land.screen.addHouse')} className="space-y-2 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <p className="font-display text-xl font-bold">{t('land.screen.addHouse')}</p>
        {list.length >= MAX_HOUSES ? (
          <p className="text-copy-15">{t('land.screen.housesFull', { max: MAX_HOUSES })}</p>
        ) : (
          <>
            <p className="text-copy-15 text-muted-foreground">{t('land.screen.addHint')}</p>
            <div className="flex flex-wrap gap-2">
              {BIRD_OPTIONS.map(({ value }) => (
                <Button key={value} kind="plain" onClick={() => change({ action: 'addHouse', to: value }, t('land.screen.added', { n: list.length + 1 }))}>
                  + {t(optionKey('bird', value))}
                </Button>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="space-y-1 rounded-xl bg-muted/50 p-3">
        <p className="text-copy-15 leading-snug">{t('groups.advice')}</p>
        {source ? <SourceNote source={source} /> : null}
      </div>
    </section>
  );
}
