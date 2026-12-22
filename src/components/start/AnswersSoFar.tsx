import { useI18n } from '@/context/I18nContext';
import type { StartAnswers, StepId } from '@/lib/startAnswers';

/** What the farmer has already answered, beside the question on wide screens. */
export function AnswersSoFar({ answers, done }: { answers: StartAnswers; done: StepId[] }) {
  const { t } = useI18n();
  const rows: Array<[label: string, value: string]> = [];
  if (done.includes('bird') && answers.goal) {
    const housing = answers.goal === 'eggs' && answers.layerHousing ? `, ${t(`start.bird.${answers.layerHousing}`)}` : '';
    rows.push([t('start.bird.question'), t(`start.bird.${answers.goal}`) + housing]);
  }
  if (done.includes('goals')) {
    if (answers.birds) rows.push([t('start.goals.birds'), answers.birds]);
    if (answers.budget) rows.push([t('start.goals.budget'), answers.budget]);
    if (answers.income) rows.push([t('start.goals.income'), answers.income]);
  }
  if (done.includes('loan') && answers.loan) rows.push([t('start.loan.question'), t(`start.loan.${answers.loan}`)]);
  if (done.includes('place') && answers.district) rows.push([t('start.place.question'), `${answers.district}, ${answers.state}`]);
  if (rows.length === 0) return null;
  return (
    <aside aria-label={t('start.soFar')} className="hidden self-start rounded-card bg-card p-6 lg:block">
      <h2 className="font-display text-lg font-extrabold">{t('start.soFar')}</h2>
      <dl className="mt-4 divide-y divide-border">
        {rows.map(([label, value]) => (
          <div key={label} className="py-3 first:pt-0 last:pb-0">
            <dt className="text-label-13 text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 text-copy-15 font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </aside>
  );
}
