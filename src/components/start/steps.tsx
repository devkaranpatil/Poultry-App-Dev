import { Art } from '@/app/art/Art';
import { PartPicture } from '@/app/art/PartPicture';
import { Button } from '@/components/ui/button';
import { fieldControlClass } from '@/components/system/Field';
import { useI18n } from '@/context/I18nContext';
import { formatNumber } from '@/lib/format';
import { START_LIMITS, goalErrors, landErrors, type AmountError, type StartAnswers } from '@/lib/startAnswers';
import { INDIAN_DISTRICTS, INDIAN_STATES } from '@/types/farm';
import { cn } from '@/lib/utils';
import { ChoiceCards } from './ChoiceCards';

type Change = (patch: Partial<StartAnswers>) => void;

const BIRD_CHIPS = [100, 500, 1000, 5000, 10000];
const BUDGET_CHIPS = [100000, 500000, 1000000, 2500000];
const INCOME_CHIPS = [10000, 25000, 50000, 100000];

function useErrorText() {
  const { t } = useI18n();
  // "Too large" says how large is allowed, so the farmer knows what to type instead.
  return (error?: AmountError, max?: number) => (error ? t(`start.error.${error}`, { max: max === undefined ? '' : formatNumber(max) }) : null);
}

/** A number box with quick-pick chips. A text input (not type=number) so "1,00,000" can be typed and kept. */
function AmountField({
  id,
  label,
  value,
  chips,
  chipLabel,
  error,
  note,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  chips: number[];
  chipLabel: (n: number) => string;
  error: string | null;
  note?: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className="text-copy-15 font-semibold">
        {label}
      </label>
      <div className="flex flex-wrap gap-2">
        {chips.map((n) => (
          <Button key={n} type="button" variant={value === String(n) ? 'default' : 'outline'} size="sm" className="min-h-10" onClick={() => onChange(String(n))}>
            {chipLabel(n)}
          </Button>
        ))}
      </div>
      <input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        className={cn(fieldControlClass, 'h-12 text-lg', error && 'border-destructive')}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : note ? `${id}-note` : undefined}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? (
        <p id={`${id}-error`} className="text-copy-14 font-semibold text-destructive">
          {error}
        </p>
      ) : (
        note && (
          <p id={`${id}-note`} className="text-label-13 text-muted-foreground">
            {note}
          </p>
        )
      )}
    </div>
  );
}

export function BirdStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  return (
    <div className="grid gap-6">
      <ChoiceCards
        name="start-goal"
        legend={t('start.bird.question')}
        value={answers.goal}
        onChange={(goal) => onChange({ goal, layerHousing: goal === 'eggs' ? answers.layerHousing : null })}
        choices={[
          { value: 'eggs', label: t('start.bird.eggs'), hint: t('start.bird.eggsHint'), picture: <Art name="hen-layer" sizes="(min-width: 640px) 176px, 96px" eager /> },
          { value: 'meat', label: t('start.bird.meat'), hint: t('start.bird.meatHint'), picture: <Art name="hen-broiler" sizes="(min-width: 640px) 176px, 96px" eager /> },
          { value: 'desi', label: t('start.bird.desi'), hint: t('start.bird.desiHint'), picture: <Art name="hen-desi" sizes="(min-width: 640px) 176px, 96px" eager /> },
        ]}
      />
      {answers.goal === 'eggs' && (
        <div className="grid gap-3">
          <p className="text-copy-17 font-semibold">{t('start.bird.housingQuestion')}</p>
          <ChoiceCards
            name="start-layer-housing"
            legend={t('start.bird.housingQuestion')}
            columns={2}
            value={answers.layerHousing}
            onChange={(layerHousing) => onChange({ layerHousing })}
            choices={[
              { value: 'cage', label: t('start.bird.cage'), picture: <PartPicture part="birds" value="layer-cage" /> },
              { value: 'floor', label: t('start.bird.floor'), picture: <PartPicture part="birds" value="layer-floor" /> },
            ]}
          />
        </div>
      )}
    </div>
  );
}

export function GoalsStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  // Chip wording as the spec writes it: ₹5 L, ₹25k.
  const moneyChip = (n: number) => (n >= 100000 ? t('start.chip.lakh', { n: n / 100000 }) : t('start.chip.thousand', { n: n / 1000 }));
  const errorText = useErrorText();
  const errors = goalErrors(answers);
  return (
    <div className="grid gap-6">
      <p className="text-copy-15 text-muted-foreground">{t('start.goals.hint')}</p>
      <div className="grid gap-6 lg:grid-cols-3">
        <AmountField id="start-birds" label={t('start.goals.birds')} value={answers.birds} chips={BIRD_CHIPS} chipLabel={formatNumber} error={errorText(errors.birds, START_LIMITS.birds)} onChange={(birds) => onChange({ birds, birdsFromExample: false })} />
        <AmountField id="start-budget" label={t('start.goals.budget')} value={answers.budget} chips={BUDGET_CHIPS} chipLabel={moneyChip} error={errorText(errors.budget, START_LIMITS.budget)} onChange={(budget) => onChange({ budget })} />
        <AmountField
          id="start-income"
          label={t('start.goals.income')}
          value={answers.income}
          chips={INCOME_CHIPS}
          chipLabel={moneyChip}
          error={errorText(errors.income, START_LIMITS.income)}
          note={t('start.goals.incomeNote')}
          onChange={(income) => onChange({ income })}
        />
      </div>
    </div>
  );
}

export function LoanStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  return (
    <ChoiceCards
      name="start-loan"
      legend={t('start.loan.question')}
      value={answers.loan}
      onChange={(loan) => onChange({ loan })}
      choices={[
        { value: 'yes', label: t('start.loan.yes') },
        { value: 'no', label: t('start.loan.no') },
        { value: 'unsure', label: t('start.loan.unsure'), hint: t('start.loan.unsureHint') },
      ]}
    />
  );
}

export function PlaceStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  const districts = INDIAN_DISTRICTS[answers.state] ?? [];
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="grid gap-2">
        <label htmlFor="start-state" className="text-copy-15 font-semibold">
          {t('start.place.state')}
        </label>
        <select id="start-state" className={cn(fieldControlClass, 'h-12 text-lg')} value={answers.state} onChange={(e) => onChange({ state: e.target.value, district: '' })}>
          <option value="">{t('start.place.choose')}</option>
          {INDIAN_STATES.map((state) => (
            <option key={state} value={state}>
              {state}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-2">
        <label htmlFor="start-district" className="text-copy-15 font-semibold">
          {t('start.place.district')}
        </label>
        <select
          id="start-district"
          className={cn(fieldControlClass, 'h-12 text-lg')}
          value={answers.district}
          disabled={districts.length === 0}
          onChange={(e) => onChange({ district: e.target.value })}
        >
          <option value="">{t('start.place.choose')}</option>
          {districts.map((district) => (
            <option key={district} value={district}>
              {district}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

const LAND_LIMIT = { landAcres: START_LIMITS.acres, landGuntha: START_LIMITS.guntha, landHectares: START_LIMITS.hectares, landSqft: START_LIMITS.sqft };

export function LandStep({ answers, onChange }: { answers: StartAnswers; onChange: Change }) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const errors = landErrors(answers);
  const box = (id: string, label: string, value: string, key: keyof typeof LAND_LIMIT, error?: AmountError) => (
    <div className="grid content-start gap-2">
      <label htmlFor={id} className="text-copy-15 font-semibold">
        {label}
      </label>
      <input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        className={cn(fieldControlClass, 'h-12 text-lg', error && 'border-destructive')}
        value={value}
        aria-invalid={error ? true : undefined}
        onChange={(e) => onChange({ [key]: e.target.value, landSkipped: false })}
      />
      {error && <p className="text-copy-14 font-semibold text-destructive">{errorText(error, LAND_LIMIT[key])}</p>}
    </div>
  );
  return (
    <div className="grid gap-5">
      <p className="text-copy-15 text-muted-foreground">{t('start.land.optional')}</p>
      <ChoiceCards
        name="start-land-unit"
        legend={t('start.land.question')}
        value={answers.landUnit}
        onChange={(landUnit) => onChange({ landUnit, landSkipped: false })}
        choices={[
          { value: 'acres', label: t('start.land.acres') },
          { value: 'guntha', label: t('start.land.guntha') },
          { value: 'hectares', label: t('start.land.hectares') },
          { value: 'sqft', label: t('start.land.sqft') },
        ]}
      />
      {answers.landUnit === 'acres' && box('start-acres', t('start.land.acres'), answers.landAcres, 'landAcres', errors.acres)}
      {answers.landUnit === 'guntha' && box('start-guntha', t('start.land.guntha'), answers.landGuntha, 'landGuntha', errors.guntha)}
      {answers.landUnit === 'hectares' && box('start-hectares', t('start.land.hectares'), answers.landHectares, 'landHectares', errors.hectares)}
      {answers.landUnit === 'sqft' && box('start-sqft', t('start.land.sqftBox'), answers.landSqft, 'landSqft', errors.sqft)}
    </div>
  );
}
