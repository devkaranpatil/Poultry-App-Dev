import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BatchLog } from '@/components/farm/BatchLog';
import { I18nProvider } from '@/context/I18nContext';
import { compareBatch, verdict, type LoggedBatch } from '@/lib/planVsActual';
import * as batchService from '@/services/batch.service';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

vi.mock('@/services/batch.service', () => ({ listBatches: vi.fn(), logBatch: vi.fn(), deleteBatch: vi.fn() }));

const result = sampleResult(SAMPLE_CONFIG, { saleInrPerKg: 110 });
const logged: LoggedBatch = {
  id: '6c1d2b1e-6a0b-4a3e-9d7e-2f2a1b0c9d8e',
  placedOn: '2026-11-01',
  birdsPlaced: 1000,
  deaths: 30,
  feedKg: 3900,
  soldKg: 2200,
  eggs: null,
  moneyInInr: 250000,
  costsInr: 230000,
  notes: null,
  createdAt: '2026-12-14T10:00:00.000Z',
};

describe('a logged batch beside the plan', () => {
  it('works out the batch’s own measures and the plan’s, scaled to the birds placed', () => {
    const measures = compareBatch(logged, result.assumptions, result.returns, 2000);
    const byId = Object.fromEntries(measures.map((measure) => [measure.id, measure]));
    expect(byId.mortality.actual).toBeCloseTo(3, 6);
    expect(byId.fcr.actual).toBeCloseTo(3900 / 2200, 6);
    expect(byId.weight.actual).toBeCloseTo(2200 / 970, 6);
    expect(byId.pricePerKg.actual).toBeCloseTo(250000 / 2200, 6);
    expect(byId.profit.actual).toBe(20000);
    expect(byId.profit.plan).toBeCloseTo((result.returns.revenuePerCycle - result.returns.costPerCycle) / 2, 6);
  });

  it('says better or worse the farm’s way round: fewer deaths and less feed are better', () => {
    expect(verdict({ id: 'mortality', plan: 5, actual: 3, higherIsBetter: false })).toBe('better');
    expect(verdict({ id: 'fcr', plan: 1.7, actual: 1.9, higherIsBetter: false })).toBe('worse');
    expect(verdict({ id: 'weight', plan: 2.2, actual: 2.21, higherIsBetter: true })).toBe('same');
    expect(verdict({ id: 'profit', plan: 100, actual: null, higherIsBetter: true })).toBeNull();
  });
});

describe('the batch card', () => {
  beforeEach(() => {
    vi.mocked(batchService.listBatches).mockReset();
    vi.mocked(batchService.logBatch).mockReset();
    window.localStorage.setItem('farm.locale', 'en');
  });

  const renderCard = (token: string | null) =>
    render(
      <MemoryRouter>
        <I18nProvider>
          <BatchLog assumptions={result.assumptions} returns={result.returns} plannedBirds={result.flock.birds} token={token} />
        </I18nProvider>
      </MemoryRouter>
    );

  it('asks a visitor to sign in', () => {
    renderCard(null);
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
    expect(batchService.listBatches).not.toHaveBeenCalled();
  });

  it('lists the farmer’s batches and saves a new one', async () => {
    vi.mocked(batchService.listBatches).mockResolvedValue([logged]);
    vi.mocked(batchService.logBatch).mockResolvedValue({ ...logged, id: 'b2', placedOn: '2026-12-01' });
    renderCard('token-1');
    const first = await screen.findByTestId('logged-batch');
    expect(within(first).getByRole('row', { name: /Deaths/ })).toHaveTextContent('3%');

    fireEvent.change(screen.getByLabelText('Feed used (kg)'), { target: { value: '4000' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Save this batch' }));
    });
    expect(batchService.logBatch).toHaveBeenCalledWith('token-1', expect.objectContaining({ birdsPlaced: result.flock.birds, feedKg: 4000, deaths: 0 }));
    await waitFor(() => expect(screen.getAllByTestId('logged-batch')).toHaveLength(2));
  });
});
