import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/context/I18nContext';
import { formatINRCompact, formatNumber } from '@/lib/format';
import { compareBatch, verdict, type LoggedBatch, type Measure } from '@/lib/planVsActual';
import type { PoultryAssumptions, PoultryReturns } from '@/lib/poultryFinance';
import { cn } from '@/lib/utils';
import { deleteBatch, listBatches, logBatch, type NewBatch } from '@/services/batch.service';

interface BatchLogProps {
  assumptions: PoultryAssumptions;
  returns: PoultryReturns;
  /** The birds the plan places in one batch. */
  plannedBirds: number;
  /** The signed-in farmer's token; without one the card asks them to sign in. */
  token: string | null;
  /** The farm's land has money that no batch counts. */
  landLeftOut?: boolean;
}

type Field = 'placedOn' | 'birdsPlaced' | 'deaths' | 'feedKg' | 'soldKg' | 'eggs' | 'moneyInInr' | 'costsInr' | 'notes';

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Item 19 of docs/next-steps.md: after building, the farmer logs each batch and sees it beside the plan, measure by
 * measure. Kept on the server for signed-in farmers (it is their record), and in "Download my data".
 */
export function BatchLog({ assumptions, returns, plannedBirds, token, landLeftOut = false }: BatchLogProps) {
  const { t } = useI18n();
  const eggs = returns.product === 'eggs';
  const [batches, setBatches] = useState<LoggedBatch[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<Record<Field, string>>({
    placedOn: today(),
    birdsPlaced: String(plannedBirds || ''),
    deaths: '0',
    feedKg: '',
    soldKg: '',
    eggs: '',
    moneyInInr: '',
    costsInr: '',
    notes: '',
  });

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setBatches(await listBatches(token));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!token) {
    return (
      <section className="space-y-2 rounded-card border border-border bg-card p-4 shadow-soft" data-testid="batch-log">
        <h2 className="font-display text-lg font-extrabold leading-snug text-foreground">{t('batchLog.title')}</h2>
        <p className="text-copy-15 leading-relaxed text-muted-foreground">{t('batchLog.signIn')}</p>
        <Link to="/login" className="inline-flex min-h-11 items-center font-semibold text-primary underline">
          {t('batchLog.signInLink')}
        </Link>
      </section>
    );
  }

  const optional = (value: string) => (value.trim() === '' ? undefined : Number(value));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const batch: NewBatch = {
      placedOn: form.placedOn,
      birdsPlaced: Number(form.birdsPlaced),
      deaths: Number(form.deaths || 0),
      feedKg: optional(form.feedKg),
      soldKg: eggs ? undefined : optional(form.soldKg),
      eggs: eggs ? optional(form.eggs) : undefined,
      moneyInInr: optional(form.moneyInInr),
      costsInr: optional(form.costsInr),
      notes: form.notes.trim() || undefined,
    };
    setBusy(true);
    try {
      const saved = await logBatch(token, batch);
      setBatches((list) => [saved, ...(list ?? [])]);
      setForm((current) => ({ ...current, deaths: '0', feedKg: '', soldKg: '', eggs: '', moneyInInr: '', costsInr: '', notes: '' }));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await deleteBatch(token, id);
      setBatches((list) => (list ?? []).filter((batch) => batch.id !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  const fields: Array<{ field: Field; type: string; step?: string }> = [
    { field: 'placedOn', type: 'date' },
    { field: 'birdsPlaced', type: 'number', step: '1' },
    { field: 'deaths', type: 'number', step: '1' },
    { field: 'feedKg', type: 'number', step: 'any' },
    eggs ? { field: 'eggs', type: 'number', step: '1' } : { field: 'soldKg', type: 'number', step: 'any' },
    { field: 'moneyInInr', type: 'number', step: 'any' },
    { field: 'costsInr', type: 'number', step: 'any' },
  ];

  const show = (measure: Measure, value: number | null) => {
    if (value === null) return '–';
    if (measure.id === 'profit') return `${value < 0 ? '-' : ''}${formatINRCompact(Math.abs(value))}`;
    if (measure.id === 'mortality') return `${formatNumber(value)}%`;
    if (measure.id === 'pricePerKg' || measure.id === 'pricePerEgg') return `₹${formatNumber(Math.round(value * 100) / 100)}`;
    return formatNumber(Math.round(value * 100) / 100);
  };

  return (
    <section className="space-y-4 rounded-card border border-border bg-card p-4 shadow-soft" data-testid="batch-log">
      <div>
        <h2 className="font-display text-lg font-extrabold leading-snug text-foreground">{t('batchLog.title')}</h2>
        <p className="mt-1 text-copy-15 leading-relaxed text-muted-foreground">{t('batchLog.hint')}</p>
        {landLeftOut ? <p className="mt-1 text-copy-15 leading-relaxed text-muted-foreground">{t('land.cost.notInBatch')}</p> : null}
      </div>

      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(event) => void submit(event)}>
        {fields.map(({ field, type, step }) => (
          <label key={field} className="space-y-1.5 text-copy-14 font-medium text-foreground">
            <span>{t(`batchLog.field.${field}`)}</span>
            <Input
              type={type}
              step={step}
              min={type === 'number' ? 0 : undefined}
              inputMode={type === 'number' ? 'decimal' : undefined}
              required={field === 'placedOn' || field === 'birdsPlaced'}
              value={form[field]}
              onChange={(event) => setForm((current) => ({ ...current, [field]: event.target.value }))}
            />
          </label>
        ))}
        <label className="space-y-1.5 text-copy-14 font-medium text-foreground sm:col-span-2">
          <span>{t('batchLog.field.notes')}</span>
          <Input maxLength={500} value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} />
        </label>
        <Button type="submit" className="sm:col-span-2" disabled={busy}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
          {t('batchLog.save')}
        </Button>
      </form>

      {error ? (
        <p role="alert" className="text-copy-14 text-destructive">
          {error}
        </p>
      ) : null}

      {batches === null ? null : batches.length === 0 ? (
        <p className="text-copy-14 text-muted-foreground">{t('batchLog.none')}</p>
      ) : (
        <ul className="space-y-3">
          {batches.map((batch) => (
            <li key={batch.id} className="rounded-card border border-border p-3" data-testid="logged-batch">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-foreground">
                  {t('batchLog.batchTitle', { date: batch.placedOn, birds: formatNumber(batch.birdsPlaced) })}
                </p>
                <Button type="button" variant="ghost" size="sm" className="h-9 w-9 shrink-0 p-0" onClick={() => void remove(batch.id)} aria-label={t('batchLog.delete')}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              <table className="mt-2 w-full text-copy-14">
                <thead>
                  <tr className="text-left text-label-12 text-muted-foreground">
                    <td />
                    <th scope="col" className="pb-1 text-right font-medium">
                      {t('batchLog.plan')}
                    </th>
                    <th scope="col" className="pb-1 text-right font-medium">
                      {t('batchLog.actual')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {compareBatch(batch, assumptions, returns, plannedBirds).map((measure) => {
                    const result = verdict(measure);
                    return (
                      <tr key={measure.id} className="border-t border-border/60">
                        <th scope="row" className="py-1.5 text-left font-medium text-muted-foreground">
                          {t(`batchLog.measure.${measure.id}`)}
                        </th>
                        <td className="kpi-value py-1.5 text-right">{show(measure, measure.plan)}</td>
                        <td
                          className={cn('kpi-value py-1.5 text-right', result === 'better' && 'text-primary', result === 'worse' && 'text-destructive')}
                          title={result ? t(`batchLog.verdict.${result}`) : undefined}
                        >
                          {show(measure, measure.actual)}
                          {result ? <span className="sr-only"> ({t(`batchLog.verdict.${result}`)})</span> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {batch.notes ? <p className="mt-2 text-label-13 text-muted-foreground">{batch.notes}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <p className="text-label-12 text-muted-foreground">{t('batchLog.privacy')}</p>
    </section>
  );
}
