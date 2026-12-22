import { useEffect, useRef } from 'react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { FarmWorkspaceProvider, useFarm } from '@/context/FarmWorkspaceContext';
import type { BirdType } from '@/types/farm';
import { FarmShell } from './shell/FarmShell';
import BirdScreen from './screens/BirdScreen';
import FarmScreen from './screens/farm/FarmScreen';
import HomeScreen from './screens/home/HomeScreen';
import PayScreen from './screens/PayScreen';

const HOME = '/new';
const FARM = '/new/farm';

/** The bird picked on the trial question goes into the sample farm. */
function TrialFarm() {
  const { state } = useLocation();
  const { patchConfig } = useFarm();
  const bird = (state as { bird?: BirdType } | null)?.bird;
  const applied = useRef(false);
  useEffect(() => {
    if (!bird || applied.current) return;
    applied.current = true;
    patchConfig({ birdType: bird });
  }, [bird, patchConfig]);
  return <FarmShell base={FARM} home={HOME} />;
}

const NotYet = () => <p className="p-8 text-lg">This screen is rebuilt in part 2. The trial has the home page, the first question, the farm and “Will it pay?”.</p>;

/** Trial of the new look at /new (part 1 of the rebuild), on the sample farm. Removed when the screens take their real addresses. */
export default function Preview() {
  const navigate = useNavigate();
  return (
    <Routes>
      <Route index element={<HomeScreen startPath={`${HOME}/start`} farmPath={FARM} />} />
      <Route path="start" element={<BirdScreen home={HOME} onDone={(bird) => navigate(FARM, { state: { bird } })} />} />
      <Route
        path="farm"
        element={
          <FarmWorkspaceProvider base="/demo">
            <TrialFarm />
          </FarmWorkspaceProvider>
        }
      >
        <Route index element={<FarmScreen payPath={`${FARM}/pay`} />} />
        <Route path="pay" element={<PayScreen farmPath={FARM} detailBase="/demo/money" />} />
        <Route path="*" element={<NotYet />} />
      </Route>
    </Routes>
  );
}
