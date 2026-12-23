import type { ReactNode } from 'react';
import { useFarm } from '@/context/FarmWorkspaceContext';
import { useI18n } from '@/context/I18nContext';
import { CATEGORY_OPTIONS, INDIAN_DISTRICTS, INDIAN_STATES, optionKey } from '@/types/farm';
import { Choices } from '../../ui/Choices';

function Pick({ id, label, empty, value, options, disabled, onChange }: { id: string; label: string; empty: string; value: string; options: readonly string[]; disabled?: boolean; onChange: (value: string) => void }): ReactNode {
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-copy-17">
        {label}
      </label>
      <select id={id} className="h-12 w-full rounded-xl border border-input bg-card px-3 text-copy-17 text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50" value={value} disabled={disabled} onChange={(event) => onChange(event.target.value)}>
        <option value="" disabled>
          {empty}
        </option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Where the farm is, which sets its climate, prices and schemes. */
export function PlaceChoices() {
  const { t } = useI18n();
  const { config, act } = useFarm();
  return (
    <>
      <Pick id="place-state" label={t('left.state')} empty={t('left.selectState')} value={config.state} options={INDIAN_STATES} onChange={(state) => act([{ action: 'state', to: state }])} />
      <Pick
        id="place-district"
        label={t('left.district')}
        empty={t('left.selectDistrict')}
        value={config.district}
        options={INDIAN_DISTRICTS[config.state] ?? []}
        disabled={!config.state}
        onChange={(district) => act([{ action: 'district', to: district }])}
      />
      <div>
        <p className="mb-1 text-copy-17">{t('design.category')}</p>
        <Choices
          compact
          label={t('design.category')}
          value={config.beneficiaryCategory}
          options={CATEGORY_OPTIONS.map(({ value }) => ({ value, label: t(optionKey('category', value)) }))}
          onChange={(category) => act([{ action: 'category', to: category }])}
        />
        <p className="mt-1.5 text-copy-14 leading-snug text-muted-foreground">{t('design.categoryHint')}</p>
      </div>
    </>
  );
}
