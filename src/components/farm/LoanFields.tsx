import { useState } from 'react';
import { useI18n } from '@/context/I18nContext';
import { Choices } from '@/app/ui/Choices';
import type { LoanTerms, RepaymentFrequency } from '@/lib/loan';
import { FigureField } from './FigureField';
import { termsProblem } from './landFigures';

export type LoanDraft = Partial<LoanTerms>;

const FREQUENCIES: RepaymentFrequency[] = ['half-yearly', 'quarterly', 'monthly'];

/** The terms of a land loan, as the bank says them; none is filled in, instalments are half-yearly unless said. */
export function LoanFields({ id, value, onChange }: { id: string; value: LoanDraft; onChange: (next: LoanDraft) => string | null }) {
  const { t } = useI18n();
  const fields = [
    { field: 'loanSharePct', label: 'land.cost.loanShare', range: { min: 0, max: 100 } },
    { field: 'interestPct', label: 'land.cost.loanInterest', range: { min: 0, max: 30 } },
    { field: 'tenureYears', label: 'land.cost.loanYears', range: { min: 1, max: 15 } },
    { field: 'moratoriumMonths', label: 'land.cost.loanHoliday', range: { min: 0, max: 36 } },
  ] as const;
  const [refused, setRefused] = useState<string | null>(null);
  /**
   * Only the field being changed is judged, so two old terms that are both wrong can be put right one after the other;
   * a change that would spoil good terms is refused. Nothing is ever changed for the farmer.
   */
  const change = (field: keyof LoanDraft, next: LoanDraft) => {
    const { tenureYears, moratoriumMonths, frequency } = next;
    const own =
      field === 'tenureYears' ? termsProblem({ tenureYears }, t)
      : field === 'moratoriumMonths' || field === 'frequency' ? termsProblem({ moratoriumMonths, frequency }, t)
      : null;
    const problem = own ?? (termsProblem(value, t) ? null : termsProblem(next, t));
    if (problem) return problem;
    setRefused(null);
    return onChange(next);
  };
  // Terms that do not go together are said as long as they stand: no loan is worked out from them.
  const wrong = refused ?? termsProblem(value, t);
  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(({ field, label, range }) => (
          <FigureField key={field} id={`${id}-${field}`} label={t(label)} value={value[field]} range={range} onFinish={(figure) => change(field, { ...value, [field]: figure ?? undefined })} />
        ))}
      </div>
      <p className="text-copy-15 font-semibold">{t('land.cost.loanOften')}</p>
      <Choices compact label={t('land.cost.loanOften')} value={value.frequency ?? 'half-yearly'} onChange={(frequency) => setRefused(change('frequency', { ...value, frequency }))} options={FREQUENCIES.map((each) => ({ value: each, label: t(`loan.freq.${each}`) }))} />
      {wrong ? (
        <p role="alert" className="text-copy-15 font-semibold text-destructive">
          {wrong}
        </p>
      ) : null}
    </div>
  );
}
