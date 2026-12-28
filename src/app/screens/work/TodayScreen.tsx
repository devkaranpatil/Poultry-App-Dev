import { useState, type FormEvent } from 'react';
import { Copy, Plus, Share2 } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useFarm, useFarmBase } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { useFarmManager, type OwnerWork } from '@/hooks/useWork';
import { houses } from '@/lib/shedGroups';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { dayName, flockName } from '@/lib/work';
import type { Flock, ManagedFarm, StockItem, StockUnit } from '@/services/manager.service';
import { optionKey, type BirdType } from '@/types/farm';
import { Button } from '../../ui/Button';
import { Choices } from '../../ui/Choices';
import { NumberStepper } from '../../ui/NumberStepper';
import { Failed, Loading, Notice } from '../../ui/States';
import { Alerts, DayScreen, FlockCard, FlockScreen, Refused, StockScreen, WorkLink, WorkPage } from './WorkParts';
import { at, field, useStockWords } from './workHelpers';

type Ready = { work: OwnerWork; data: ManagedFarm };

/** Asks once more before something is lost for good. */
function Sure({ ask, warning, yes, busy, onYes }: { ask: string; warning: string; yes: string; busy: boolean; onYes: () => void }) {
  const { t } = useI18n();
  const [asked, setAsked] = useState(false);
  if (!asked) {
    return (
      <Button kind="quiet" className="text-destructive" onClick={() => setAsked(true)}>
        {ask}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={ask} className="rounded-xl bg-destructive/[0.06] p-3">
      <p className="text-copy-17">{warning}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button kind="plain" className="text-destructive" disabled={busy} onClick={onYes}>
          {yes}
        </Button>
        <Button kind="quiet" onClick={() => setAsked(false)}>
          {t('work.no')}
        </Button>
      </div>
    </div>
  );
}

type Free = { birdType: BirdType; houseId?: string; shedNo: number };
/** Names a shed: by its house, or by its bird where the house is not known. */
const value = ({ birdType, houseId, shedNo }: Pick<Flock, 'birdType' | 'houseId' | 'shedNo'>) => `${houseId ? `house ${houseId}` : birdType}:${shedNo}`;

/** The chicks came: a flock starts. */
function NewFlockScreen({ work, data, onDone }: Ready & { onDone: () => void }) {
  const { t } = useI18n();
  const farm = useFarm();
  // The sheds without birds; every flock lives in one of these.
  const sheds: Free[] = data.houses
    ? data.houses.flatMap(({ id, birdType, shedCount }) => Array.from({ length: shedCount }, (_, i) => ({ birdType, houseId: id, shedNo: i + 1 })))
    : // A server from before flocks knew their house counts the sheds through all houses of a bird.
      data.kinds.flatMap((kind) => Array.from({ length: kind.sheds }, (_, i) => ({ birdType: kind.birdType, shedNo: i + 1 })));
  const taken = new Set(data.flocks.filter((flock) => !flock.closedOn).map(value));
  const free = sheds.filter((shed) => !taken.has(value(shed)));
  const [picked, setPicked] = useState<string | null>(null);
  const shed: Free | undefined = free.find((each) => value(each) === picked) ?? free[0];
  const [placedOn, setPlacedOn] = useState(data.today);
  // A count the farmer gave is theirs: choosing another shed does not write over it.
  const [typed, setTyped] = useState<number | null>(null);
  // The birds one shed of its house holds; a farm may have two houses of one bird.
  const holds = () => {
    const all = houses(farm.config);
    const house = all.find((each) => each.id === shed?.houseId) ?? all.find((each) => each.birdType === shed?.birdType);
    return house ? Math.round(house.birds / Math.max(1, house.shedCount)) || 1000 : 1000;
  };
  const birds = typed ?? holds();
  if (!shed) {
    return (
      <WorkPage back title={t('work.newFlock')}>
        <Notice>{t('work.allTaken')}</Notice>
      </WorkPage>
    );
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (await work.run(work.api!.addFlock({ ...shed, placedOn, birdsPlaced: birds }))) onDone();
  };
  return (
    <WorkPage back title={t('work.newFlock')}>
      <form onSubmit={submit} className="space-y-5">
        {free.length > 1 ? (
          <Choices compact label={t('work.whichShed')} value={value(shed)} onChange={setPicked} options={free.map((each) => ({ value: value(each), label: flockName(each, data, t) }))} />
        ) : (
          <p className="text-copy-17 font-semibold">{flockName(shed, data, t)}</p>
        )}
        <NumberStepper id="flock-birds" label={t('work.howMany')} value={birds} step={1} min={1} max={1_000_000} next={(from, direction) => from + direction * 50} onCommit={setTyped} />
        <label className="block text-copy-17">
          {t('work.cameOn')}
          <input type="date" required value={placedOn} max={data.today} onChange={(event) => setPlacedOn(event.target.value)} className={cn(field, 'mt-1')} />
        </label>
        <Button type="submit" disabled={work.busy} className="w-full">
          {t(work.busy ? 'work.saving' : 'work.save')}
        </Button>
      </form>
      <Refused why={work.refused} />
    </WorkPage>
  );
}

/** Selling the birds ends the flock; a flock written by mistake can go. */
function EndFlock({ work, data, flock, onDone }: Ready & { flock: Flock; onDone: () => void }) {
  const { t } = useI18n();
  const [soldOn, setSoldOn] = useState(data.today);
  return (
    <section aria-labelledby="work-end" className="space-y-3 border-t border-border pt-5">
      {flock.closedOn ? null : (
        <form
          className="space-y-3"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await work.run(work.api!.closeFlock(flock.id, soldOn))) onDone();
          }}
        >
          <h2 id="work-end" className="font-display text-2xl font-bold">
            {t('work.sold')}
          </h2>
          <p className="text-copy-17">{t('work.soldHint')}</p>
          <label className="block text-copy-17">
            {t('work.soldOn')}
            <input type="date" required value={soldOn} min={flock.placedOn} max={data.today} onChange={(event) => setSoldOn(event.target.value)} className={cn(field, 'mt-1')} />
          </label>
          <Button type="submit" kind="plain" disabled={work.busy}>
            {t('work.endFlock')}
          </Button>
        </form>
      )}
      <Sure ask={t('work.deleteFlock')} warning={t('work.deleteFlockSure')} yes={t('work.deleteYes')} busy={work.busy} onYes={async () => { if (await work.run(work.api!.removeFlock(flock.id))) onDone(); }} />
    </section>
  );
}

/** The farmer's own level for a warning, and taking a thing off the list. */
function StockSettings({ work, item }: { work: OwnerWork; item: StockItem }) {
  const { t } = useI18n();
  return (
    <details className="mt-3">
      <summary className="min-h-11 cursor-pointer py-2 text-copy-17 font-semibold text-primary">{t('work.moreSettings')}</summary>
      <div className="space-y-3 pt-2">
        <NumberStepper id={`low-${item.id}`} label={t('work.warnAt', { unit: t(`work.unit.${item.unit}`) })} value={item.lowAt ?? 0} step={0.5} min={0} max={1_000_000} next={(from, direction) => from + direction * (item.kind === 'feed' ? 50 : 1)} onCommit={(low) => void work.run(work.api!.setLowAt(item.id, low || null))} />
        <Sure ask={t('work.deleteStock')} warning={t('work.deleteStockSure')} yes={t('work.deleteYes')} busy={work.busy} onYes={() => void work.run(work.api!.removeStock(item.id))} />
      </div>
    </details>
  );
}

const UNITS: StockUnit[] = ['kg', 'bags', 'litres', 'doses', 'pieces'];

function NewStock({ work, data }: Ready) {
  const { t } = useI18n();
  const hasFeed = data.stock.some((item) => item.kind === 'feed');
  const [kind, setKind] = useState<StockItem['kind']>('feed');
  const shown = hasFeed ? 'other' : kind;
  const [name, setName] = useState('');
  const [unit, setUnit] = useState<StockUnit>('bags');
  const [amount, setAmount] = useState(0);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const feed = shown === 'feed';
    if (await work.run(work.api!.addStock({ kind: shown, name: feed ? 'Feed' : name.trim(), unit: feed ? 'kg' : unit, amount, lowAt: null }))) {
      setName('');
      setAmount(0);
    }
  };
  return (
    <form onSubmit={submit} aria-labelledby="work-new-stock" className="space-y-4 border-t border-border pt-5">
      <h2 id="work-new-stock" className="font-display text-2xl font-bold">
        {t('work.addStock')}
      </h2>
      {hasFeed ? null : <Choices compact label={t('work.addStock')} value={kind} onChange={setKind} options={[{ value: 'feed', label: t('work.feed') }, { value: 'other', label: t('work.somethingElse') }]} />}
      {shown === 'other' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-copy-17">
            {t('work.stockName')}
            <input required maxLength={60} value={name} onChange={(event) => setName(event.target.value)} className={cn(field, 'mt-1')} />
          </label>
          <label className="block text-copy-17">
            {t('work.unitLabel')}
            <select value={unit} onChange={(event) => setUnit(UNITS.find((each) => each === event.target.value) ?? 'bags')} className={cn(field, 'mt-1')}>
              {UNITS.map((each) => (
                <option key={each} value={each}>
                  {t(`work.unit.${each}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      ) : null}
      <NumberStepper id="new-stock-amount" label={t('work.haveNow', { unit: t(`work.unit.${shown === 'feed' ? 'kg' : unit}`) })} value={amount} step={0.5} min={0} max={1_000_000} next={(from, direction) => from + direction * (shown === 'feed' ? 50 : 1)} onCommit={setAmount} />
      <Button type="submit" kind="plain" disabled={work.busy}>
        <Plus aria-hidden />
        {t('work.add')}
      </Button>
    </form>
  );
}

/** Who helps on the farm: a link for each, seen once. */
function WorkersScreen({ work, data }: Ready) {
  const { t, language } = useI18n();
  const [name, setName] = useState('');
  const [invited, setInvited] = useState<{ name: string; link: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const asked = name.trim();
    let link = '';
    const sent = work.api!.invite(asked).then(({ manager, code }) => {
      // After the #, so the code is never sent to the website's server.
      link = `${window.location.origin}/join#${code}`;
      return manager;
    });
    if (!(await work.run(sent))) return;
    setInvited({ name: asked, link });
    setCopied(false);
    setName('');
  };
  const copy = () => navigator.clipboard?.writeText(invited!.link).then(() => setCopied(true), () => undefined);
  const share = () => void navigator.share({ text: t('work.inviteText', { link: invited!.link }) }).catch(() => undefined);
  return (
    <WorkPage back title={t('work.workers')} about={t('work.workersAbout')}>
      {invited ? (
        <section aria-live="polite" className="space-y-3 rounded-2xl bg-accent p-4 text-accent-foreground">
          <p className="text-copy-17 font-semibold">{t('work.linkFor', { name: invited.name })}</p>
          <input readOnly aria-label={t('work.linkFor', { name: invited.name })} value={invited.link} onFocus={(event) => event.target.select()} className={cn(field, 'text-foreground')} />
          <p className="text-copy-15">{t('work.linkOnce')}</p>
          <div className="flex flex-wrap gap-2">
            {typeof navigator.share === 'function' ? (
              <Button onClick={share}>
                <Share2 aria-hidden />
                {t('work.shareLink')}
              </Button>
            ) : null}
            <Button kind="plain" onClick={copy}>
              <Copy aria-hidden />
              {t(copied ? 'work.copied' : 'work.copyLink')}
            </Button>
          </div>
        </section>
      ) : null}
      {data.workers.length > 0 ? (
        <ul className="divide-y divide-border">
          {data.workers.map((worker) => (
            <li key={worker.id} data-testid="worker" className="space-y-1 py-3">
              <p className="text-copy-17 font-semibold">{worker.name}</p>
              <p className="text-copy-15 text-muted-foreground">
                {worker.lastSeenAt
                  ? t('work.lastSeen', { day: new Date(worker.lastSeenAt).toLocaleString(`${language}-IN-u-nu-latn`, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) })
                  : worker.inviteEndsAt && Date.parse(worker.inviteEndsAt) > Date.now()
                    ? t('work.notJoined', { day: new Date(worker.inviteEndsAt).toLocaleDateString(`${language}-IN-u-nu-latn`, { day: 'numeric', month: 'short' }) })
                    : t('work.linkOver')}
              </p>
              <Sure ask={t('work.removeWorker', { name: worker.name })} warning={t('work.removeWorkerSure')} yes={t('work.removeYes')} busy={work.busy} onYes={() => void work.run(work.api!.removeWorker(worker.id))} />
            </li>
          ))}
        </ul>
      ) : null}
      <form onSubmit={submit} className="space-y-3 border-t border-border pt-5">
        <label className="block text-copy-17">
          {t('work.workerName')}
          <input required maxLength={60} value={name} onChange={(event) => setName(event.target.value)} className={cn(field, 'mt-1')} />
        </label>
        <Button type="submit" disabled={work.busy}>
          <Plus aria-hidden />
          {t('work.makeLink')}
        </Button>
      </form>
      <Refused why={work.refused} />
    </WorkPage>
  );
}

function Home({ data }: { data: ManagedFarm }) {
  const { t, language } = useI18n();
  const running = data.flocks.filter((flock) => !flock.closedOn);
  const closed = data.flocks.filter((flock) => flock.closedOn);
  const stockWords = useStockWords(data.stock);
  const newFlock = (
    <Button asChild kind={running.length ? 'plain' : 'main'}>
      <Link to={at('new')}>
        <Plus aria-hidden />
        {t('work.newFlock')}
      </Link>
    </Button>
  );
  return (
    <WorkPage title={t('work.today')} about={dayName(data.today, language, true)}>
      {running.length > 0 || data.alerts.length > 0 ? <Alerts data={data} /> : null}
      {running.length > 0 ? (
        <section aria-labelledby="work-flocks">
          <h2 id="work-flocks" className="mb-2 font-display text-2xl font-bold">
            {t('work.flocks')}
          </h2>
          <ul className="space-y-3">
            {running.map((flock) => (
              <FlockCard key={flock.id} flock={flock} data={data} />
            ))}
          </ul>
          <div className="mt-4">{newFlock}</div>
        </section>
      ) : (
        <Notice action={newFlock}>{t('work.start')}</Notice>
      )}
      <div>
        <WorkLink to="stock" title={t('work.stock')} about={stockWords} />
        <WorkLink to="workers" title={t('work.workers')} about={data.workers.length ? data.workers.map((worker) => worker.name).join(', ') : t('work.workersAbout')} />
      </div>
      {closed.length > 0 ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2 text-copy-17 font-semibold text-primary">{t('work.oldFlocks')}</summary>
          <ul className="divide-y divide-border">
            {closed.map((flock) => (
              <li key={flock.id}>
                <Link to={at('flock', { flock: flock.id })} className="block py-3 hover:bg-accent">
                  <span className="block text-copy-17 font-semibold">{flockName(flock, data, t)}</span>
                  <span className="block text-copy-15 text-muted-foreground">
                    {dayName(flock.placedOn, language)} – {dayName(flock.closedOn!, language)} · {t('work.flockEnd', { birds: formatNumber(flock.birdsNow), deaths: formatNumber(flock.deaths) })}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </WorkPage>
  );
}

/** Daily work on the farmer's own farm: what needs attention, each flock's day, stock and workers. */
export default function TodayScreen() {
  const { t, language } = useI18n();
  const base = useFarmBase();
  const work = useFarmManager();
  const navigate = useNavigate();
  const [search] = useSearchParams();
  const { data } = work;
  const home = () => navigate({ search: '' });

  if (base !== '/farm') {
    return (
      <WorkPage title={t('work.today')}>
        <Notice action={<Button asChild><Link to="/signup">{t('demo.signup')}</Link></Button>}>{t('work.needAccount')}</Notice>
      </WorkPage>
    );
  }
  if (!work.farmId) {
    return (
      <WorkPage title={t('work.today')}>
        <Notice action={<Button asChild kind="plain"><Link to={base}>{t('farm.tab.farm')}</Link></Button>}>{t('work.needSaved')}</Notice>
      </WorkPage>
    );
  }
  if (!data) {
    return <WorkPage title={t('work.today')}>{work.query.isError ? <Failed message={t('work.loadFailed')} onRetry={() => void work.query.refetch()} /> : <Loading label={t('common.loading')} />}</WorkPage>;
  }

  const ready = { work, data };
  const open = search.get('do');
  const flock = data.flocks.find((each) => each.id === search.get('flock'));
  // Each screen starts fresh, without what was refused on another.
  if (open === 'day' && flock && !flock.closedOn) return <DayScreen key={`${flock.id}${search.get('day')}`} {...ready} flock={flock} asked={search.get('day')} onDone={home} />;
  if (open === 'flock' && flock) {
    return (
      <FlockScreen key={flock.id} {...ready} flock={flock} ended={flock.closedOn !== null} about={t(flock.closedOn ? 'work.flockEnd' : 'work.flockNow', { birds: formatNumber(flock.birdsNow), days: flock.ageDays, deaths: formatNumber(flock.deaths) }) + (flock.readyOn && !flock.closedOn ? ` · ${t('work.readyOn', { day: dayName(flock.readyOn, language) })}` : '')}>
        <EndFlock {...ready} flock={flock} onDone={home} />
      </FlockScreen>
    );
  }
  if (open === 'new') return <NewFlockScreen {...ready} onDone={home} />;
  if (open === 'stock') {
    return (
      <StockScreen {...ready} extra={(item) => <StockSettings work={work} item={item} />}>
        <NewStock {...ready} />
      </StockScreen>
    );
  }
  if (open === 'workers') return <WorkersScreen {...ready} />;
  return <Home data={data} />;
}
