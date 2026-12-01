import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { computeLoanPlan, poultryLoanTerms } from '@/lib/loan';
import type { FarmFacts } from '@/lib/planConfig';
import { FarmStatus } from '@/pages/farm/FarmStatus';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const result = sampleResult();
const terms = poultryLoanTerms(SAMPLE_CONFIG.birdType);
const farm = {
  isVisualizerReady: true,
  calculationError: null,
  displayedResult: result,
  config: SAMPLE_CONFIG,
  financials: result.returns,
  loanTerms: terms,
  busy: false,
  missingItems: [] as string[],
  retry: vi.fn(),
};
vi.mock('@/context/FarmWorkspaceContext', () => ({ useFarm: () => farm, useFarmBase: () => '/farm' }));

function renderStatus() {
  let facts: FarmFacts | null = null;
  render(
    <MemoryRouter>
      <I18nProvider>
        <FarmStatus>
          {(f) => {
            facts = f;
            return <p>figures</p>;
          }}
        </FarmStatus>
      </I18nProvider>
    </MemoryRouter>
  );
  return () => facts as unknown as FarmFacts;
}

beforeEach(() => {
  window.localStorage.setItem('farm.locale', 'en');
  farm.busy = false;
});

describe('FarmStatus', () => {
  it("gives the sections the farmer's own money after the loan on the Loan screen", () => {
    const facts = renderStatus();
    const margin = computeLoanPlan(result.returns.capitalCost, result.returns.subsidyAmount, result.returns, terms).margin;
    expect(facts().ownMoneyInr).toBe(margin);
    expect(facts().ownMoneyInr).toBeLessThan(result.financedCost);
  });

  it('says the figures are updating while a new calculation runs, and keeps showing the old ones', () => {
    farm.busy = true;
    renderStatus();
    expect(screen.getByRole('status')).toHaveTextContent('Updating…');
    expect(screen.getByText('figures')).toBeInTheDocument();
  });
});
