import { screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { saveDraft } from '@/lib/configPersistence';
import { computeLoanPlan, ownMoneyAfterLoan, poultryLoanTerms } from '@/lib/loan';
import { farmSummary } from './helpers/farmSummary';
import { sampleResult } from './helpers/poultryResult';
import { calc, PUNE, renderFarm } from './helpers/renderFarm';

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  calc.mockResolvedValue({ ...sampleResult(), shedCount: 2, sections: farmSummary().sections, monthlyProfitInr: -12000 });
});

describe('the farm tab bar', () => {
  it('shows the tabs under the farm’s base, marks Farm, and shows the headline figures', async () => {
    saveDraft(PUNE);
    renderFarm('/demo/water');
    const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
    const href = (name: string) => within(tabs).getByRole('link', { name }).getAttribute('href');
    expect(href('Farm')).toBe('/demo');
    expect(href('Cost')).toBe('/demo/money/cost');
    expect(href('Earnings')).toBe('/demo/money/earnings');
    expect(href('Loan & schemes')).toBe('/demo/money/loan');
    expect(href('Risk')).toBe('/demo/money/risk');
    // The guide answers questions on every page; there is no chat page.
    expect(within(tabs).queryByRole('link', { name: 'Ask AI' })).toBeNull();
    expect(href('Report')).toBe('/demo/money/report');
    expect(within(tabs).getByRole('link', { name: 'Farm' })).toHaveAttribute('aria-current', 'page');
    expect(await screen.findByTestId('top-figures', {}, { timeout: 3000 })).toHaveTextContent(/Total cost/);
  });

  it('marks the money tab that is open', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/money/loan');
    const tabs = await screen.findByRole('navigation', { name: 'Farm tabs' }, { timeout: 3000 });
    expect(within(tabs).getByRole('link', { name: 'Loan & schemes' })).toHaveAttribute('aria-current', 'page');
    expect(within(tabs).getByRole('link', { name: 'Farm' })).not.toHaveAttribute('aria-current');
  });

  it('opens the farm for an old Ask AI address', async () => {
    saveDraft(PUNE);
    renderFarm('/demo/ask');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
  });

  it('works out own money after the loan the same way as the Loan screen', () => {
    const r = sampleResult();
    const terms = poultryLoanTerms('broiler');
    expect(ownMoneyAfterLoan(r.returns, terms)).toBe(computeLoanPlan(r.returns.capitalCost, r.returns.subsidyAmount, r.returns, terms).margin);
  });
});
