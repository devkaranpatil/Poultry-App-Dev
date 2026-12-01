import { Navigate, useSearchParams } from 'react-router-dom';
import { PageHeader } from '@/components/system/Display';
import { SectionHome } from '@/components/farm/sections/SectionHome';
import { isStepId } from '@/components/workspace/steps';
import { useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { pathForStep } from '@/lib/farmPaths';
import { FarmStatus } from './FarmStatus';

/** /farm (or /demo): the farm as seven sections. An old ?step= address goes to that screen. */
export default function FarmHome() {
  const { t } = useI18n();
  const base = useFarmBase();
  const [params] = useSearchParams();
  const step = params.get('step');
  if (isStepId(step)) return <Navigate to={pathForStep(step, base)} replace />;
  return (
    <>
      <PageHeader title={t('farm.title')} description={t('farm.subtitle')} />
      <div className="mt-8">
        <FarmStatus>{(facts) => <SectionHome facts={facts} basePath={base} />}</FarmStatus>
      </div>
    </>
  );
}
