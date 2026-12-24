import { useEffect, useState, type ReactNode } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { LogoMark } from '@/components/brand/Logo';
import { APP_NAME } from '@/config/app';
import { useI18n } from '@/context/I18nContext';
import { useWorkerWork } from '@/hooks/useWork';
import { dayName } from '@/lib/work';
import { ManagerError, joinFarm, loadWorkKey, saveWorkKey } from '@/services/manager.service';
import { Button } from '../../ui/Button';
import { Failed, Loading, Notice } from '../../ui/States';
import { Alerts, DayScreen, FlockCard, FlockScreen, StockScreen, WorkLink, WorkPage } from './WorkParts';
import { useStockWords } from './workHelpers';

/** Around a worker's pages: whose farm it is, and the language. No menu: there is nothing else here. */
function Frame({ farm, children }: { farm?: string; children: ReactNode }) {
  const { t, language, setLanguage } = useI18n();
  return (
    <div className="min-h-dvh bg-background text-copy-17 text-foreground">
      <header className="on-field flex h-16 items-center gap-3 px-4">
        <LogoMark className="h-9 w-9" />
        <p className="min-w-0 flex-1 truncate font-semibold">{farm ?? APP_NAME}</p>
        <select aria-label={t('work.language')} value={language} onChange={(event) => setLanguage(event.target.value as typeof language)} className="min-h-11 rounded-xl border border-input bg-card px-2 text-foreground">
          <option value="en">English</option>
          <option value="hi">हिन्दी</option>
          <option value="mr">मराठी</option>
        </select>
      </header>
      <main>{children}</main>
    </div>
  );
}

/** The link a farmer sent. Joining takes a tap, so a message app that looks at the link does not use it up. */
export function JoinScreen() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [code] = useState(() => window.location.hash.slice(1));
  const [state, setState] = useState<'idle' | 'joining' | 'over' | 'failed'>('idle');
  // The code leaves the address, so it is not kept in the browser's history.
  useEffect(() => {
    if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname);
  }, []);

  const join = async () => {
    setState('joining');
    try {
      saveWorkKey(await joinFarm(code));
      navigate('/work', { replace: true });
    } catch (error) {
      setState(error instanceof ManagerError && (error.status === 410 || error.status === 400) ? 'over' : 'failed');
    }
  };

  if (!code && loadWorkKey()) return <Navigate to="/work" replace />;
  return (
    <Frame>
      <WorkPage title={t('work.joinTitle')} about={t('work.joinAbout')}>
        {!code || state === 'over' ? (
          <Notice>{t('work.askNewLink')}</Notice>
        ) : (
          <>
            {state === 'failed' ? <Failed message={t('work.offline')} /> : null}
            <Button className="w-full" disabled={state === 'joining'} onClick={() => void join()}>
              {t(state === 'joining' ? 'work.joining' : 'work.join')}
            </Button>
          </>
        )}
      </WorkPage>
    </Frame>
  );
}

/** A worker's phone: today's work on the farm, and never any money. */
export function WorkerScreen() {
  const { t, language } = useI18n();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const [key] = useState(loadWorkKey);
  const work = useWorkerWork(key);
  const { data } = work;
  const stockWords = useStockWords(data?.stock ?? []);
  const gone = [work.query.error, work.refused].some((error) => error instanceof ManagerError && error.status === 401);

  if (!key || gone) {
    return (
      <Frame>
        <WorkPage title={t('work.joinTitle')}>
          <Notice>{t(gone ? 'work.takenOff' : 'work.askNewLink')}</Notice>
        </WorkPage>
      </Frame>
    );
  }
  if (!data) {
    return (
      <Frame>
        <WorkPage title={t('work.today')}>{work.query.isError ? <Failed message={t('work.loadFailed')} onRetry={() => void work.query.refetch()} /> : <Loading label={t('common.loading')} />}</WorkPage>
      </Frame>
    );
  }
  const open = search.get('do');
  const flock = data.flocks.find((each) => each.id === search.get('flock'));
  return (
    <Frame farm={data.farm}>
      {open === 'day' && flock ? (
        <DayScreen key={`${flock.id}${search.get('day')}`} work={work} data={data} flock={flock} asked={search.get('day')} onDone={() => navigate({ search: '' })} />
      ) : open === 'flock' && flock ? (
        <FlockScreen key={flock.id} work={work} data={data} flock={flock} />
      ) : open === 'stock' ? (
        <StockScreen work={work} data={data} />
      ) : (
        <WorkPage title={t('work.hello', { name: data.worker })} about={dayName(data.today, language, true)}>
          {data.flocks.length === 0 ? (
            <Notice>{t('work.noFlocks')}</Notice>
          ) : (
            <>
              <Alerts alerts={data.alerts} flocks={data.flocks} />
              <ul className="space-y-3">
                {data.flocks.map((each) => (
                  <FlockCard key={each.id} flock={each} flocks={data.flocks} today={data.today} />
                ))}
              </ul>
            </>
          )}
          <WorkLink to="stock" title={t('work.stock')} about={stockWords} />
        </WorkPage>
      )}
    </Frame>
  );
}
