import { Navigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import FarmScreen from '@/app/screens/farm/FarmScreen';
import { isSectionId } from '@/components/farm/sections/sectionContent';
import { useFarmBase } from '@/context/FarmWorkspaceContext';
import { pathForStep } from '@/lib/farmPaths';
import { isStepId } from '@/lib/steps';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Old designer and site addresses (`design`, `sheds/site`): the shed's size, keeping a share link's setup. */
export function ShedsRedirect() {
  const base = useFarmBase();
  const { search } = useLocation();
  return <Navigate to={{ pathname: `${base}/sheds`, search }} replace />;
}

/** The farm screen at its address, and every old address of a farm sent where its screen is now. */
export default function FarmPage() {
  const { param } = useParams();
  const [search] = useSearchParams();
  const base = useFarmBase();
  const step = search.get('step');
  if (!param && isStepId(step)) return <Navigate to={pathForStep(step, base)} replace />;
  if (param && UUID.test(param)) return <Navigate to={base === '/farm' ? `/farm/open/${param}` : base} replace />;
  if (param === 'money') return <Navigate to={`${base}/money/cost`} replace />;
  if (param && !isSectionId(param)) return <Navigate to={base} replace />;
  return <FarmScreen />;
}
