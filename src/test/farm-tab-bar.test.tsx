import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { placeAt } from '@/app/shell/places';
import { saveDraft } from '@/lib/configPersistence';
import { computeLoanPlan, ownMoneyAfterLoan, poultryLoanTerms } from '@/lib/loan';
import { currentPath } from './helpers/locationPath';
import { farmSummary } from './helpers/farmSummary';
import { sampleResult } from './helpers/poultryResult';
import { calc, PUNE, renderFarm } from './helpers/renderFarm';

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  calc.mockResolvedValue({ ...sampleResult(), shedCount: 2, sections: farmSummary().sections, monthlyProfitInr: -12000 });
});

describe('the places of a farm', () => {
  it('shows five places under the farm’s base and marks the open one', async () => {
    saveDraft(PUNE);
    renderFarm('/demo/water');
    // The same five stand in the header of a laptop and at the bottom of a phone; CSS shows one of them.
    const [nav] = await screen.findAllByRole('navigation', { name: 'Farm pages' }, { timeout: 3000 });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Farm', '/demo'],
      ['Today', '/demo/today'],
      ['Will it pay?', '/demo/pay'],
      ['Loan', '/demo/money/loan'],
      ['Report', '/demo/money/report'],
    ]);
    expect(links.map((link) => link.getAttribute('aria-current'))).toEqual(['page', null, null, null, null]);
  });

  it.each([
    ['', 'farm'],
    ['/chickens', 'farm'],
    ['/today', 'today'],
    ['/pay', 'pay'],
    ['/money/cost', 'pay'],
    ['/money/risk', 'pay'],
    ['/money/loan', 'loan'],
    ['/money/loan/', 'loan'],
    ['/money/summary', 'report'],
  ])('counts %s as the place %s', (path, place) => {
    expect(placeAt(`/start/farm${path}`, '/start/farm').id).toBe(place);
  });

  it('opens the farm for an old Ask AI address', async () => {
    saveDraft(PUNE);
    renderFarm('/demo/ask');
    await screen.findByTestId('viewer', {}, { timeout: 3000 });
    expect(currentPath()).toBe('/demo');
  });

  it('works out own money after the loan the same way as the Loan screen', () => {
    const r = sampleResult();
    const terms = poultryLoanTerms('broiler');
    expect(ownMoneyAfterLoan(r.returns, terms)).toBe(computeLoanPlan(r.returns.capitalCost, r.returns.subsidyAmount, r.returns, terms).margin);
  });
});
