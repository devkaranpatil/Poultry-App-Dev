import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { DEFAULT_CONFIG } from '@/types/farm';
import type { FarmPart } from '@/lib/farmParts';
import { Button } from '../../ui/Button';

/** A farm without a size or a place has no figures yet: an invitation to start, or what is still missing. */
export function FarmStart({ part, onOpen }: { part: FarmPart | null; onOpen: (part: FarmPart) => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  if (farm.isVisualizerReady) return null;
  const placed = Boolean(farm.config.state && farm.config.district);
  const go = (to: FarmPart) => {
    onOpen(to);
    // The button that was pressed is gone now; the keyboard goes on from the part it opened.
    document.getElementById(`part-${to}`)?.focus({ preventScroll: true });
  };
  const startRecommended = () => {
    // Only the sizes: what was chosen already, such as the place or the bird, stays.
    const { length, width, eavesHeight, ridgeHeight } = DEFAULT_CONFIG;
    farm.replaceConfig({ ...farm.config, length, width, eavesHeight, ridgeHeight });
    go(placed ? 'size' : 'climate');
  };
  const next: FarmPart = placed ? 'size' : 'climate';
  return (
    <div className="space-y-3 rounded-2xl bg-accent p-4 text-accent-foreground">
      <p role="status" className="text-copy-17">
        {farm.isBlankSetup ? t('farm.startPrompt', { recommended: t('setup.recommended') }) : t('farm.finishFirst', { items: farm.missingItems.join(', ') })}
      </p>
      {farm.isUnsized ? <Button onClick={startRecommended}>{t('setup.recommended')}</Button> : null}
      {!farm.isBlankSetup && next !== part ? (
        <Button kind={farm.isUnsized ? 'plain' : undefined} onClick={() => go(next)}>
          {t(next === 'climate' ? 'farm3d.choosePlace' : 'design.tab.size')}
        </Button>
      ) : null}
    </div>
  );
}
