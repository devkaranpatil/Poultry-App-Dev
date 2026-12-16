import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DesignCompare } from '@/components/farm/DesignCompare';
import { I18nProvider } from '@/context/I18nContext';
import { poultryLoanTerms } from '@/lib/loan';
import * as calculation from '@/services/calculation.service';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, compareDesign: vi.fn() };
});

const result = sampleResult(SAMPLE_CONFIG, { saleInrPerKg: 110 });
const biggerConfig = { ...SAMPLE_CONFIG, length: 95 };
const bigger = sampleResult(biggerConfig, { saleInrPerKg: 110 });

function renderCompare(onUseDesign = vi.fn()) {
  window.localStorage.setItem('farm.locale', 'en');
  render(
    <I18nProvider>
      <DesignCompare config={SAMPLE_CONFIG} assumptions={result.assumptions} result={result} loanTerms={poultryLoanTerms('broiler')} onUseDesign={onUseDesign} />
    </I18nProvider>
  );
  return onUseDesign;
}

describe('compare with another design', () => {
  beforeEach(() => {
    vi.mocked(calculation.compareDesign).mockReset();
  });

  it('asks the server for the other design and shows both side by side', async () => {
    vi.mocked(calculation.compareDesign).mockResolvedValue({ changes: [{ field: 'size', from: '', to: '' }], config: biggerConfig, assumptions: bigger.assumptions, result: bigger });
    renderCompare();
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '5000' } });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    });
    expect(calculation.compareDesign).toHaveBeenCalledWith(SAMPLE_CONFIG, result.assumptions, { birds: 5000 });

    const table = await screen.findByTestId('compare-table');
    const birdsRow = within(table).getByRole('row', { name: /Birds/ });
    expect(birdsRow).toHaveTextContent(result.flock.birds.toLocaleString('en-IN'));
    expect(birdsRow).toHaveTextContent(bigger.flock.birds.toLocaleString('en-IN'));
    expect(within(table).getByRole('row', { name: /Bank loan/ })).toBeInTheDocument();
  });

  it('takes the other design into the farm', async () => {
    vi.mocked(calculation.compareDesign).mockResolvedValue({ changes: [], config: biggerConfig, assumptions: bigger.assumptions, result: bigger });
    const onUse = renderCompare();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Use this design' }));
    expect(onUse).toHaveBeenCalledWith(expect.objectContaining({ length: 95, width: SAMPLE_CONFIG.width, birdType: 'broiler' }));
  });

  it('says why when the other design cannot be built', async () => {
    vi.mocked(calculation.compareDesign).mockRejectedValue(new Error('Too many birds for one shed'));
    renderCompare();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    });
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Too many birds for one shed'));
  });
});
