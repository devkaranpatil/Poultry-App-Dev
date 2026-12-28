import { createRequire } from 'module';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { SavedSetupsDialog } from '@/components/farm/SavedSetupsDialog';
import { I18nProvider } from '@/context/I18nContext';
import { formatINR } from '@/lib/format';
import { poultryLoanTerms } from '@/lib/loan';
import { defaultPoultryAssumptions } from '@/lib/poultryFinance';
import { calculateFarm } from '@/services/calculation.service';
import { listConfigurations, type SavedConfiguration } from '@/services/configuration.service';
import { DEFAULT_CONFIG, type FarmConfig } from '@/types/farm';

vi.mock('@/services/configuration.service', () => ({ addFarm: vi.fn(), deleteConfiguration: vi.fn(), listConfigurations: vi.fn() }));
vi.mock('@/services/calculation.service', () => ({ calculateFarm: vi.fn() }));

const { runPoultryCalculation: run } = createRequire(import.meta.url)('../../backend/services/poultry/calculator');

const base: FarmConfig = { ...DEFAULT_CONFIG, state: 'Maharashtra', district: 'Nagpur' };
const saved = (id: string, config: FarmConfig): SavedConfiguration => ({ id, name: `Farm ${id}`, configType: 'poultry', config, description: '', updatedAt: '2026-12-01T00:00:00Z' });

describe('comparing saved farms', () => {
  it('gives a cost a bird for one house with rent, and none for several houses', async () => {
    const rented: FarmConfig = { ...base, land: { areaSqm: 4000, parts: [{ kind: 'lease', areaSqm: 1000, rentInrPerYear: 40000 }] } };
    const several: FarmConfig = { ...base, length: 20, others: [{ ...base, id: 'h2', prices: {} }] };
    const results = [run(rented).result, run(several).result];
    expect(results[0].farm).toBeDefined();
    vi.mocked(listConfigurations).mockResolvedValue([saved('a', rented), saved('b', several)]);
    vi.mocked(calculateFarm).mockResolvedValueOnce(results[0]).mockResolvedValueOnce(results[1]);
    window.localStorage.setItem('farm.locale', 'en');
    render(
      <MemoryRouter>
        <I18nProvider>
          <SavedSetupsDialog open onOpenChange={() => {}} token="t" currentConfig={base} currentLoan={poultryLoanTerms('broiler')} financeAssumptions={defaultPoultryAssumptions('broiler')} />
        </I18nProvider>
      </MemoryRouter>
    );
    for (const box of await screen.findAllByRole('checkbox')) fireEvent.click(box);
    fireEvent.click(screen.getByRole('button', { name: /compare/i }));
    const row = (await screen.findByRole('rowheader', { name: 'Cost a bird' })).closest('tr')!;
    expect([...row.querySelectorAll('td')].map((cell) => cell.textContent)).toEqual([formatINR(results[0].cost.costPerBird), '—']);
  });
});
