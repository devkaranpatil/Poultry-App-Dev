import { PageHeader } from '@/components/system/Display';
import { SectionHome } from '@/components/farm/sections/SectionHome';
import { useI18n } from '@/context/I18nContext';
import { FarmStatus } from './FarmStatus';

/** /farm: the farmer's own farm as seven sections. */
export default function FarmHome() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t('farm.title')} description={t('farm.subtitle')} />
      <div className="mt-8">
        <FarmStatus>{(facts) => <SectionHome facts={facts} basePath="/farm" />}</FarmStatus>
      </div>
    </>
  );
}
