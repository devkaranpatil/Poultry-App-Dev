import { Art, type ArtName } from '@/app/art/Art';
import { rupees } from '@/components/assistant/words';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { goalErrors, landErrors, parseAmount, type StartAnswers, type StepId } from '@/lib/startAnswers';
import { cn } from '@/lib/utils';

const HEN: Record<NonNullable<StartAnswers['goal']>, ArtName> = { eggs: 'hen-layer', meat: 'hen-broiler', desi: 'hen-desi' };

/** The farm so far: each answer lands in its place, and a tap on one goes back to its question. A row of answers on a phone. */
export function FarmBoard({ answers, step, onGo }: { answers: StartAnswers; step: StepId; onGo: (step: StepId) => void }) {
  const { t } = useI18n();
  const wrong = { ...goalErrors(answers), ...landErrors(answers) };
  const number = (text: string) => parseAmount(text, { max: Infinity }).value ?? 0;
  const money = (text: string, bad: unknown) => (text.trim() && !bad ? rupees(number(text), t) : '');
  const land = { acres: answers.landAcres, guntha: answers.landGuntha, hectares: answers.landHectares, sqft: answers.landSqft }[answers.landUnit];
  const cells: Array<{ id: string; step: StepId; wide?: boolean; value: string }> = [
    { id: 'place', step: 'place', wide: true, value: [answers.district, answers.state].filter(Boolean).join(', ') },
    {
      id: 'bird',
      step: 'bird',
      wide: true,
      value: answers.goal ? [t(`start.bird.${answers.goal}`), answers.goal === 'eggs' && answers.layerHousing ? t(`start.bird.${answers.layerHousing}`) : ''].filter(Boolean).join(', ') : '',
    },
    { id: 'flock', step: 'goals', value: answers.birds.trim() && !wrong.birds ? t('guide.said.birds', { n: formatNumber(number(answers.birds)) }) : '' },
    { id: 'income', step: 'goals', value: money(answers.income, wrong.income) },
    { id: 'money', step: 'goals', value: money(answers.budget, wrong.budget) },
    { id: 'loan', step: 'loan', value: answers.loan && answers.budget.trim() ? t(`start.loan.${answers.loan}`) : '' },
    { id: 'land', step: 'land', wide: true, value: land.trim() && !wrong[answers.landUnit] && !answers.landSkipped ? `${land} ${t(`start.land.${answers.landUnit}`)}` : '' },
  ];
  return (
    <aside aria-label={t('board.title')} className="min-w-0 lg:flex lg:flex-col lg:rounded-[2rem] lg:border lg:border-border lg:bg-card/50 lg:p-8">
      <div className="hidden items-center justify-between gap-4 lg:flex">
        <h2 className="font-display text-2xl font-bold">{t('board.title')}</h2>
        <div key={answers.goal} className="setup-land h-24 w-24">
          <Art name={answers.goal ? HEN[answers.goal] : 'shed'} sizes="96px" eager />
        </div>
      </div>
      <ul className="setup-board flex gap-2 overflow-x-auto lg:mt-4 lg:grid lg:flex-1 lg:auto-rows-fr lg:grid-cols-2 lg:gap-3 lg:overflow-visible">
        {cells.map((cell) => {
          const label = t(`board.${cell.id}`);
          const inside = (
            <>
              <span className="block text-label-13 text-muted-foreground">{label}</span>
              {cell.value ? (
                <span key={cell.value} className="setup-land block whitespace-nowrap font-display text-copy-17 font-bold lg:mt-1 lg:whitespace-normal lg:text-xl">
                  {cell.value}
                </span>
              ) : (
                <span aria-hidden className="mt-3 block h-0.5 w-16 rounded-full bg-border" />
              )}
            </>
          );
          const box = cn(
            'h-full w-full rounded-2xl border px-4 py-2 text-left lg:p-4',
            cell.value ? 'border-border bg-card' : 'border-dashed border-border',
            cell.step === step && 'setup-now border-primary'
          );
          return (
            <li key={cell.id} className={cn('shrink-0 lg:min-w-0', cell.wide && 'lg:col-span-2', !cell.value && 'hidden lg:block')}>
              {cell.value && cell.step !== step ? (
                <button type="button" className={cn(box, 'hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring')} aria-label={t('board.change', { what: label, value: cell.value })} onClick={() => onGo(cell.step)}>
                  {inside}
                </button>
              ) : (
                <div className={box}>{inside}</div>
              )}
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
