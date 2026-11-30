import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import Start from '@/pages/Start';
import StartResult from '@/pages/StartResult';
import { EMPTY_ANSWERS, saveStartAnswers } from '@/lib/startAnswers';
import * as calculationService from '@/services/calculation.service';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);

function renderAt(path: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[path]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start" element={<Start />} />
            <Route path="/start/result" element={<StartResult />} />
          </Routes>
        </AuthProvider>
      </I18nProvider>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  plan.mockReset();
  window.localStorage.clear();
  saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune', birds: '6000' });
});

describe('Plan 2 follow-ups', () => {
  it('marks the orientation advice as not verified and names the shed length default', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary({ shedLengthSource: 'planner-default' }), goal: { reached: true, limits: [] } });
    renderAt('/start/result');
    expect(await screen.findByText(/east to west/)).toHaveTextContent('not verified');
    expect(screen.getByText(/planner default, not an official norm/)).toBeInTheDocument();
  });

  it('shows one plan for a backyard flock when the loan answer is "Not sure"', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'desi', state: 'Maharashtra', district: 'Pune', budget: '100000', loan: 'unsure' });
    const backyard = farmSummary({ housingSystem: 'backyard', shedCount: 1 });
    plan.mockResolvedValue({
      kind: 'compare',
      withLoan: { kind: 'plan', plan: backyard, goal: { reached: true, limits: [] } },
      withoutLoan: { kind: 'plan', plan: backyard, goal: { reached: true, limits: [] } },
    });
    renderAt('/start/result');
    expect(await screen.findByText(/backyard flock this small/)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'With a loan or without' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open my farm' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save to my account' })).toBeInTheDocument();
  });

  it('says in each comparison column whether the goal is met', async () => {
    saveStartAnswers({ ...EMPTY_ANSWERS, goal: 'meat', state: 'Maharashtra', district: 'Pune', budget: '500000', loan: 'unsure', income: '50000' });
    plan.mockResolvedValue({
      kind: 'compare',
      withLoan: { kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } },
      withoutLoan: { kind: 'plan', plan: farmSummary(), goal: { reached: false, limits: [{ code: 'income-short', monthlyProfitInr: 20000, incomeMonthlyInr: 50000 }] } },
    });
    renderAt('/start/result');
    expect(await screen.findByRole('region', { name: 'With a bank loan' })).toHaveTextContent('This farm meets everything you asked for.');
    expect(screen.getByRole('region', { name: 'Without a loan' })).toHaveTextContent(/less than the/);
  });

  it('asks the farmer to change their answers when the planner refuses them', async () => {
    plan.mockRejectedValue(new calculationService.RequestError('Birds must be a number', 400));
    renderAt('/start/result');
    expect(await screen.findByText('Some of your answers need checking.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Change my answers' }));
    expect(await screen.findByRole('heading', { name: 'What do you want to raise?' })).toBeInTheDocument();
  });

  it('still offers Try again for a rate limit, which is not the answers', async () => {
    plan.mockRejectedValue(new calculationService.RequestError('Too many requests', 429));
    renderAt('/start/result');
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByText('Some of your answers need checking.')).toBeNull();
  });

  it('moves focus to the new question when the farmer goes on', async () => {
    window.localStorage.clear();
    renderAt('/start');
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Tell us what you know' })).toHaveFocus());
  });

  it('builds money chips from translated units', async () => {
    window.localStorage.clear();
    renderAt('/start');
    fireEvent.click(await screen.findByRole('radio', { name: /Meat/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByRole('button', { name: '₹25 L' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '₹10k' })).toBeInTheDocument();
  });
});
