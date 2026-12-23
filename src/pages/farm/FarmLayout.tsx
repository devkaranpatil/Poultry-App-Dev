import { Navigate } from 'react-router-dom';
import { FarmShell } from '@/app/shell/FarmShell';
import { FarmWorkspaceProvider, type FarmBase } from '@/context/FarmWorkspaceContext';
import { loadGuestFarm } from '@/lib/guestFarm';
import { loadStartAnswers, toPlanRequest } from '@/lib/startAnswers';

/** Every farm page (/farm, /demo for the sample farm, or /start/farm for the guest farm): one farm and the frame around it. */
export default function FarmLayout({ base = '/farm' }: { base?: FarmBase }) {
  // No guest farm (or one that cannot be read): the visitor answers the questions first, or sees the result of the
  // answers they already gave (an old /start/farm link), which builds the farm again.
  if (base === '/start/farm' && !loadGuestFarm()) {
    const answers = loadStartAnswers();
    return <Navigate to={answers && toPlanRequest(answers) ? '/start/result' : '/start'} replace />;
  }
  return (
    <FarmWorkspaceProvider base={base}>
      <FarmShell />
    </FarmWorkspaceProvider>
  );
}
