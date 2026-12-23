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
  const startRecommended = () => {
    farm.replaceConfig({ ...DEFAULT_CONFIG, state: '', district: '' });
    // Everything but the place is set now.
    onOpen('climate');
  };
  const next: FarmPart = !farm.config.state || !farm.config.district ? 'climate' : 'size';
  return (
    <div className="space-y-3 rounded-2xl bg-accent p-4 text-accent-foreground">
      <p role="status" className="text-copy-17">
        {farm.isBlankSetup ? t('farm.startPrompt', { recommended: t('setup.recommended') }) : t('farm.finishFirst', { items: farm.missingItems.join(', ') })}
      </p>
      {farm.isBlankSetup ? (
        <Button onClick={startRecommended}>{t('setup.recommended')}</Button>
      ) : next !== part ? (
        <Button onClick={() => onOpen(next)}>{t(next === 'climate' ? 'farm3d.choosePlace' : 'design.tab.size')}</Button>
      ) : null}
    </div>
  );
}
