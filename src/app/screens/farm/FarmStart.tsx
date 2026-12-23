import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { DEFAULT_CONFIG } from '@/types/farm';
import type { FarmPart } from '@/lib/farmParts';
import { Button } from '../../ui/Button';
import { SidePanel } from './SidePanel';

/** A farm without a size or a place has no figures yet: an invitation to start, or what is still missing. */
export function FarmStart({ onOpen }: { onOpen: (part: FarmPart) => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  const startRecommended = () => {
    farm.replaceConfig({ ...DEFAULT_CONFIG, state: '', district: '' });
    // Everything but the place is set now.
    onOpen('climate');
  };
  const needsPlace = !farm.config.state || !farm.config.district;
  return (
    <SidePanel>
      <p role="status" className="text-copy-17">
        {farm.isBlankSetup ? t('farm.startPrompt', { recommended: t('setup.recommended') }) : t('farm.finishFirst', { items: farm.missingItems.join(', ') })}
      </p>
      <div className="flex flex-wrap gap-2">
        {farm.isBlankSetup ? <Button onClick={startRecommended}>{t('setup.recommended')}</Button> : null}
        {!farm.isBlankSetup && needsPlace ? <Button onClick={() => onOpen('climate')}>{t('farm3d.choosePlace')}</Button> : null}
        {!farm.isBlankSetup && !needsPlace ? <Button onClick={() => onOpen('size')}>{t('design.tab.size')}</Button> : null}
      </div>
    </SidePanel>
  );
}
