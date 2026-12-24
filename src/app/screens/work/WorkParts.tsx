import { useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, Check, ChevronRight, CircleAlert, Clock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { addDays, dayName, flockName, openDays } from '@/lib/work';
import { ManagerError, type DayEntry, type FarmAlert, type FlockDay, type StockItem, type WorkApi, type WorkDay, type WorkFlock } from '@/services/manager.service';
import type { Work } from '@/hooks/useWork';
import { Button } from '../../ui/Button';
import { SourceNote, VerifyMark } from '../../ui/Marks';
import { NumberStepper } from '../../ui/NumberStepper';
import { Notice } from '../../ui/States';
import { at, field } from './workHelpers';

/** One screen of the work: its name, the way back, and what it is about. */
export function WorkPage({ title, about, back = false, children }: { title: string; about?: ReactNode; back?: boolean; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-2xl px-4 pb-28 pt-6 sm:px-6 sm:pt-8">
      {back ? (
        <Button kind="quiet" asChild className="-ml-3 mb-1 px-3">
          <Link to={{ search: '' }}>
            <ArrowLeft aria-hidden />
            {t('work.today')}
          </Link>
        </Button>
      ) : null}
      <h1 className="font-display text-heading-32 font-bold">{title}</h1>
      {about ? <p className="mt-1 text-copy-17 text-muted-foreground">{about}</p> : null}
      <div className="mt-6 space-y-8">{children}</div>
    </div>
  );
}

const REASONS: Record<string, string> = { 'too-many-deaths': 'work.tooManyDeaths', 'shed-taken': 'work.shedTaken', 'feed-exists': 'work.feedExists' };

/** Why a change was not saved, in the farmer's words. */
export function Refused({ why }: { why: unknown }) {
  const { t } = useI18n();
  if (!why) return null;
  const reason = why instanceof ManagerError ? (why.code && REASONS[why.code]) || (why.status === 0 ? 'work.offline' : 'work.failed') : 'work.failed';
  return (
    <p role="alert" className="rounded-xl bg-destructive/[0.06] p-3 text-copy-17 font-semibold text-destructive">
      {t(reason)}
    </p>
  );
}

/** What needs attention, worst first; each row opens the screen that settles it. */
export function Alerts({ alerts, flocks }: { alerts: FarmAlert[]; flocks: WorkFlock[] }) {
  const { t, language } = useI18n();
  if (alerts.length === 0) {
    return (
      <p className="flex items-center gap-3 rounded-2xl bg-accent p-4 text-copy-17 font-semibold text-accent-foreground">
        <Check className="h-6 w-6 shrink-0" aria-hidden />
        {t('work.allWell')}
      </p>
    );
  }
  const target = (alert: FarmAlert) => {
    if (alert.stockId || !alert.flockId) return at('stock');
    if (alert.id === 'not-written') return at('day', { flock: alert.flockId, day: String(alert.vars.day) });
    return at('flock', { flock: alert.flockId });
  };
  return (
    <section aria-labelledby="work-alerts">
      <h2 id="work-alerts" className="mb-2 font-display text-2xl font-bold">
        {t('work.attention')}
      </h2>
      <ul data-testid="work-alerts" className="space-y-2">
        {alerts.map((alert) => {
          const now = alert.level === 'now';
          const Icon = now ? CircleAlert : Clock;
          const vars = Object.fromEntries(
            Object.entries(alert.vars).map(([name, value]) => [name, name === 'day' || name === 'until' ? dayName(String(value), language) : name === 'unit' ? t(`work.unit.${value}`) : typeof value === 'number' ? formatNumber(value) : value])
          );
          return (
            <li key={`${alert.id}-${alert.flockId ?? alert.stockId}-${alert.vars.fromDay ?? ''}`} data-alert={alert.id}>
              <Link
                to={target(alert)}
                className={cn(
                  'flex min-h-14 items-center gap-3 rounded-2xl border-2 bg-card p-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  now ? 'border-destructive/50 hover:bg-destructive/[0.04]' : 'border-warning/50 hover:bg-warning/[0.06]'
                )}
              >
                <Icon className={cn('h-6 w-6 shrink-0', now ? 'text-destructive' : 'text-warning')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-copy-17 font-semibold leading-snug">{t(`work.alert.${alert.id}`, vars)}</span>
                  {alert.birdType && alert.shedNo ? <span className="block text-copy-15 text-muted-foreground">{flockName({ birdType: alert.birdType, shedNo: alert.shedNo }, flocks, t)}</span> : null}
                  {alert.id === 'deaths-sudden' ? (
                    <span className="mt-0.5 block text-copy-15">
                      {t('work.callVet')} <VerifyMark />
                    </span>
                  ) : null}
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One flock on the first screen: how it is, and the one thing to do. */
export function FlockCard({ flock, flocks, today }: { flock: WorkFlock; flocks: WorkFlock[]; today: string }) {
  const { t } = useI18n();
  const written = flock.days.find((each) => each.day === today);
  return (
    <li data-testid="flock-card" className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <h3 className="font-display text-2xl font-bold">{flockName(flock, flocks, t)}</h3>
      <p className="text-copy-17 text-muted-foreground">{t('work.flockNow', { birds: formatNumber(flock.birdsNow), days: flock.ageDays })}</p>
      {written ? <p className="mt-2 text-copy-17">{dayWords(written, flock.eggs, t)}</p> : null}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button asChild kind={written ? 'plain' : 'main'} className="max-sm:w-full">
          <Link to={at('day', { flock: flock.id, day: today })}>{t(written ? 'work.changeToday' : 'work.writeToday')}</Link>
        </Button>
        <Button asChild kind="quiet" className="max-sm:w-full">
          <Link to={at('flock', { flock: flock.id })}>{t('work.vaccinesAndDays')}</Link>
        </Button>
      </div>
    </li>
  );
}

function dayWords(day: FlockDay, eggs: boolean, t: ReturnType<typeof useI18n>['t']): string {
  return [
    t('work.died', { count: formatNumber(day.deaths) }),
    ...(day.feedKg === null ? [] : [t('work.fed', { kg: formatNumber(day.feedKg) })]),
    ...(eggs && day.eggs !== null ? [t('work.laid', { count: formatNumber(day.eggs) })] : []),
  ].join(' · ');
}

function DayForm({ flock, day, busy, onSave }: { flock: WorkFlock; day: string; busy: boolean; onSave: (entry: DayEntry) => void }) {
  const { t } = useI18n();
  const written = flock.days.find((each) => each.day === day);
  const [deaths, setDeaths] = useState(written?.deaths ?? 0);
  const [feedKg, setFeedKg] = useState(written?.feedKg ?? 0);
  const [eggs, setEggs] = useState(written?.eggs ?? 0);
  const [note, setNote] = useState(written?.note ?? '');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    // Feed or eggs left at nothing were not counted.
    onSave({ deaths, feedKg: feedKg || null, eggs: flock.eggs && eggs ? eggs : null, note: note.trim() || null });
  };
  return (
    <form onSubmit={submit} className="space-y-5">
      <NumberStepper id="day-deaths" label={t('work.deaths')} value={deaths} step={1} min={0} max={flock.birdsNow + (written?.deaths ?? 0)} onCommit={setDeaths} />
      <NumberStepper id="day-feed" label={t('work.feedKg')} value={feedKg} step={0.5} min={0} max={1_000_000} next={(from, direction) => from + direction * 5} onCommit={setFeedKg} />
      {flock.eggs ? <NumberStepper id="day-eggs" label={t('work.eggs')} value={eggs} step={1} min={0} max={1_000_000} next={(from, direction) => from + direction * 10} onCommit={setEggs} /> : null}
      <label className="block text-copy-17">
        {t('work.note')}
        <textarea value={note} maxLength={300} rows={2} onChange={(event) => setNote(event.target.value)} className={cn(field, 'mt-1')} />
      </label>
      <Button type="submit" disabled={busy} className="w-full">
        {t(busy ? 'work.saving' : 'work.save')}
      </Button>
    </form>
  );
}

/** Writing one day of a flock. */
export function DayScreen<T extends WorkDay>({ work, data, flock, asked, onDone }: { work: Work<T, WorkApi<T>>; data: T; flock: WorkFlock; asked: string | null; onDone: () => void }) {
  const { t, language } = useI18n();
  const days = openDays(data.today, flock.ageDays);
  const [day, setDay] = useState(asked && days.includes(asked) ? asked : data.today);
  const name = (each: string) => (each === data.today ? t('work.today') : each === addDays(data.today, -1) ? t('work.yesterday') : dayName(each, language, true));
  return (
    <WorkPage back title={flockName(flock, data.flocks, t)} about={t('work.flockNow', { birds: formatNumber(flock.birdsNow), days: flock.ageDays })}>
      <label className="block text-copy-17">
        {t('work.whichDay')}
        <select value={day} onChange={(event) => { work.clear(); setDay(event.target.value); }} className={cn(field, 'mt-1')}>
          {days.map((each) => (
            <option key={each} value={each}>
              {name(each)}
              {flock.days.some((written) => written.day === each) ? ` (${t('work.written')})` : ''}
            </option>
          ))}
        </select>
      </label>
      <DayForm key={day} flock={flock} day={day} busy={work.busy} onSave={async (entry) => { if (await work.run(work.api!.writeDay(flock.id, day, entry))) onDone(); }} />
      <Refused why={work.refused} />
    </WorkPage>
  );
}

/** The vaccinations of a flock and the days written. `children`: what only the farmer can do with it. */
export function FlockScreen<T extends WorkDay>({ work, data, flock, ended = false, about, children }: { work: Work<T, WorkApi<T>>; data: T; flock: WorkFlock; /** Its birds are sold: nothing is due any more. */ ended?: boolean; about?: ReactNode; children?: ReactNode }) {
  const { t, language } = useI18n();
  // The first one is given at the hatchery.
  const vaccinations = flock.vaccinations?.filter((each) => each.fromDay > 0) ?? null;
  return (
    <WorkPage back title={flockName(flock, data.flocks, t)} about={about ?? t('work.flockNow', { birds: formatNumber(flock.birdsNow), days: flock.ageDays })}>
      <section aria-labelledby="work-vaccines">
        <h2 id="work-vaccines" className="font-display text-2xl font-bold">
          {t('work.vaccines')}
        </h2>
        {vaccinations === null || !flock.vaccinationSource ? (
          <p className="mt-2 text-copy-17">{t('work.noSchedule')}</p>
        ) : (
          <>
            {vaccinations.length === 0 ? <p className="mt-2 text-copy-17">{t('work.noneDue')}</p> : null}
            <ul className="mt-2 divide-y divide-border">
              {vaccinations.map((each) => {
                const late = !ended && !each.doneOn && each.to < data.today;
                const when = each.from === each.to ? dayName(each.from, language) : `${dayName(each.from, language)} – ${dayName(each.to, language)}`;
                return (
                  <li key={each.fromDay} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1">
                      <span className="block text-copy-17 font-semibold leading-snug">{each.vaccine}</span>
                      <span className={cn('block text-copy-15', late ? 'font-semibold text-destructive' : 'text-muted-foreground')}>
                        {each.doneOn ? t('work.doneOn', { day: dayName(each.doneOn, language) }) : late ? t('work.wasDue', { day: when }) : when} · {each.route}
                      </span>
                    </span>
                    {!ended && (each.doneOn || each.from <= data.today) ? (
                      <Button
                        kind={each.doneOn ? 'quiet' : 'plain'}
                        disabled={work.busy}
                        aria-label={`${t(each.doneOn ? 'work.takeBack' : 'work.done')}: ${each.vaccine}`}
                        onClick={() => void work.run(work.api!.setVaccinated(flock.id, each.fromDay, !each.doneOn))}
                      >
                        {each.doneOn ? t('work.takeBack') : t('work.done')}
                      </Button>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="mb-1 mt-3 text-copy-15">{t('work.vetDecides')}</p>
            <SourceNote source={flock.vaccinationSource} />
          </>
        )}
      </section>
      <Refused why={work.refused} />
      <section aria-labelledby="work-days">
        <h2 id="work-days" className="font-display text-2xl font-bold">
          {t('work.days')}
        </h2>
        {flock.days.length === 0 ? (
          <p className="mt-2 text-copy-17">{t('work.noDays')}</p>
        ) : (
          <ul className="mt-2 divide-y divide-border">
            {flock.days.map((day) => (
              <li key={day.day} className="py-2.5 text-copy-17">
                <span className="font-semibold">{dayName(day.day, language, true)}</span>
                <span className="block">{dayWords(day, flock.eggs, t)}</span>
                {day.note || day.by ? <span className="block text-copy-15 text-muted-foreground">{[day.note, day.by].filter(Boolean).join(' · ')}</span> : null}
              </li>
            ))}
          </ul>
        )}
      </section>
      {children}
    </WorkPage>
  );
}

function StockRow({ item, busy, onMove, children }: { item: StockItem; busy: boolean; onMove: (change: number) => Promise<boolean>; children?: ReactNode }) {
  const { t } = useI18n();
  const [amount, setAmount] = useState(0);
  const unit = t(`work.unit.${item.unit}`);
  const move = async (sign: 1 | -1) => {
    if (await onMove(sign * amount)) setAmount(0);
  };
  return (
    <li data-testid="stock-item" className="rounded-2xl border border-border bg-card p-4">
      <h3 className="text-copy-17 font-semibold">{item.kind === 'feed' ? t('work.feed') : item.name}</h3>
      <p className="font-display text-2xl font-bold tabular-nums">
        {formatNumber(Math.max(0, item.left))} {unit}
      </p>
      <div className="mt-3 space-y-3">
        <NumberStepper id={`stock-${item.id}`} label={t('work.amount', { unit })} value={amount} step={0.5} min={0} max={1_000_000} next={(from, direction) => from + direction * (item.kind === 'feed' ? 50 : 1)} onCommit={setAmount} />
        <div className="grid grid-cols-2 gap-2">
          <Button kind="plain" disabled={busy || amount === 0} onClick={() => void move(1)}>
            {t('work.cameIn')}
          </Button>
          <Button kind="plain" disabled={busy || amount === 0} onClick={() => void move(-1)}>
            {t('work.usedUp')}
          </Button>
        </div>
      </div>
      {children}
    </li>
  );
}

/** What is left, and what came in or was used. */
export function StockScreen<T extends WorkDay>({ work, data, extra, children }: { work: Work<T, WorkApi<T>>; data: T; extra?: (item: StockItem) => ReactNode; children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <WorkPage back title={t('work.stock')} about={data.stock.some((item) => item.kind === 'feed') ? t('work.feedByItself') : undefined}>
      {data.stock.length === 0 ? (
        <Notice>{t('work.noStock')}</Notice>
      ) : (
        <ul className="space-y-3">
          {data.stock.map((item) => (
            <StockRow key={item.id} item={item} busy={work.busy} onMove={(change) => work.run(work.api!.moveStock(item.id, change))}>
              {extra?.(item)}
            </StockRow>
          ))}
        </ul>
      )}
      <Refused why={work.refused} />
      {children}
    </WorkPage>
  );
}

/** A way to another screen of the work. */
export function WorkLink({ to, title, about }: { to: string; title: string; about: string }) {
  return (
    <Link to={at(to)} className="flex min-h-16 items-center gap-3 border-t border-border py-3 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      <span className="min-w-0 flex-1">
        <span className="block font-display text-xl font-bold">{title}</span>
        <span className="block text-copy-15 text-muted-foreground">{about}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0" aria-hidden />
    </Link>
  );
}
