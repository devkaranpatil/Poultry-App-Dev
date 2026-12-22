import { ArrowRight, Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/context/I18nContext';
import { startTalking } from '@/lib/guideVoice';
import { useMyFarms } from '@/hooks/useMyFarms';
import { Button } from '../ui/Button';

/** The page's main step: plan a farm, or, for a farmer who has one, view it and plan another. `demoPath` adds the sample farm. */
export function PlanButtons({ startPath, demoPath }: { startPath: string; demoPath?: string }) {
  const { t } = useI18n();
  const farms = useMyFarms();
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      <Button asChild className="min-h-14 text-lg">
        <Link to={farms ? farms.path : startPath} onClick={farms ? undefined : startTalking}>
          {t(!farms ? 'home3.start' : farms.count > 1 ? 'home3.viewFarms' : 'home3.viewFarm')}
          <ArrowRight aria-hidden />
        </Link>
      </Button>
      {farms ? (
        <Button asChild kind="plain" className="min-h-14 bg-transparent">
          <Link to={startPath} onClick={startTalking}>
            <Plus aria-hidden />
            {t('home3.planNew')}
          </Link>
        </Button>
      ) : demoPath ? (
        <Button asChild kind="plain" className="min-h-14 bg-transparent">
          <Link to={demoPath}>{t('landing.tryDemo')}</Link>
        </Button>
      ) : null}
    </div>
  );
}
