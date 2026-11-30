import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { AuthProvider } from '@/context/AuthContext';
import StartFarm from '@/pages/StartFarm';
import { EMPTY_ANSWERS, saveStartAnswers } from '@/lib/startAnswers';
import * as calculationService from '@/services/calculation.service';
import { farmSummary } from './helpers/farmSummary';

vi.mock('@/lib/supabase', async () => (await import('./helpers/mockSupabase')).supabaseModule);
vi.mock('@/services/calculation.service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/calculation.service')>();
  return { ...actual, planFarm: vi.fn() };
});
const plan = vi.mocked(calculationService.planFarm);

function renderSection(section: string) {
  window.localStorage.setItem('farm.locale', 'en');
  return render(
    <MemoryRouter initialEntries={[`/start/farm/${section}`]}>
      <I18nProvider>
        <AuthProvider>
          <Routes>
            <Route path="/start/farm" element={<StartFarm />} />
            <Route path="/start/farm/:section" element={<StartFarm />} />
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
  plan.mockResolvedValue({ kind: 'plan', plan: farmSummary(), goal: { reached: true, limits: [] } });
});

describe('a farm section', () => {
  it('shows the parts for Water, with its share of the total cost and its unverified source', async () => {
    renderSection('water');
    expect(await screen.findByRole('heading', { level: 1, name: 'Water' })).toBeInTheDocument();
    expect(screen.getByText('Your birds drink about 2,820 litres a day, and up to 4,620 litres on hot days.')).toBeInTheDocument();
    const need = screen.getByRole('region', { name: 'What you need' });
    expect(within(need).getByText('Water a day in hot weather')).toBeInTheDocument();
    expect(within(need).getByText('180 m of drinker space')).toBeInTheDocument();
    const cost = screen.getByRole('region', { name: 'Cost for this section' });
    expect(within(cost).getByText('Borewell, tank and pipes')).toBeInTheDocument();
    expect(within(cost).getByText(/of your .* total/)).toBeInTheDocument();
    expect(screen.getByText(/Ontario OMAFRA/)).toBeInTheDocument();
    expect(screen.getAllByText(/not verified/).length).toBeGreaterThan(0);
    expect(screen.getByRole('link', { name: 'All sections' })).toHaveAttribute('href', '/start/farm');
  });

  it('says "Not yet sourced" for missing figures instead of a blank or NaN', async () => {
    renderSection('feed');
    const need = await screen.findByRole('region', { name: 'What you need' });
    expect(within(need).getByText('Calcium and shell grit').nextSibling).toHaveTextContent('Not yet sourced');
    expect(document.body.textContent).not.toMatch(/NaN|undefined/);
  });

  it('lists the biosecurity tips under Chickens & health, and the orientation under Climate', async () => {
    const view = renderSection('chickens');
    const how = await screen.findByRole('region', { name: 'How to do it' });
    expect(within(how).getByText(/footbath with disinfectant/)).toBeInTheDocument();
    expect(screen.getByText('You keep 6,000 birds; plan for about 5% of each batch to die.')).toBeInTheDocument();
    view.unmount();

    renderSection('climate');
    const climateHow = await screen.findByRole('region', { name: 'How to do it' });
    expect(within(climateHow).getByText(/east to west/)).toBeInTheDocument();
    expect(screen.getByText('April, May are the months to plan cooling for.')).toBeInTheDocument();
  });

  it('shows every cost line under Money, and a manure page without a cost', async () => {
    const view = renderSection('money');
    const cost = await screen.findByRole('region', { name: 'All costs' });
    expect(within(cost).getByText('Shed (civil work)')).toBeInTheDocument();
    expect(within(cost).getByText('Labour')).toBeInTheDocument();
    expect(screen.getByText(/loses about/)).toBeInTheDocument();
    view.unmount();

    renderSection('manure');
    expect(await screen.findByText('No building cost for this section.')).toBeInTheDocument();
    expect(screen.getByText('The manure figure for this bird is not yet sourced.')).toBeInTheDocument();
  });

  it('sends an unknown section back to the farm home', async () => {
    renderSection('garden');
    expect(await screen.findByRole('heading', { level: 1, name: 'Your farm' })).toBeInTheDocument();
  });

  it('says "Not yet sourced" on the Money card when the monthly profit is missing', async () => {
    const base = farmSummary();
    plan.mockResolvedValue({
      kind: 'plan',
      plan: farmSummary({ sections: base.sections.map((s) => (s.id === 'money' ? { ...s, quantities: { ...s.quantities, monthlyProfitInr: null } } : s)) }),
      goal: { reached: true, limits: [] },
    });
    renderSection('');
    const card = (await screen.findByRole('link', { name: /Money/ })) as HTMLElement;
    expect(card).toHaveTextContent('Not yet sourced');
    expect(card).not.toHaveTextContent('₹0');
  });
});

describe('singular wording for one shed and one hot month', () => {
  it('says 1 shed and 1 hot month, not 1 sheds', async () => {
    const one = farmSummary({ shedCount: 1 });
    one.sections = one.sections.map((s) =>
      s.id === 'sheds' ? { ...s, quantities: { ...s.quantities, shedCount: 1 } } : s.id === 'climate' ? { ...s, quantities: { ...s.quantities, hotMonths: ['APR'] } } : s
    );
    plan.mockResolvedValue({ kind: 'plan', plan: one, goal: { reached: true, limits: [] } });
    renderSection('');
    expect(await screen.findByRole('link', { name: /Sheds & land/ })).toHaveTextContent('1 shed, 912 m²');
    expect(screen.getByRole('link', { name: /Climate/ })).toHaveTextContent('1 hot month');
  });

  it('says 1 shed in the short sentence', async () => {
    plan.mockResolvedValue({ kind: 'plan', plan: farmSummary({ shedCount: 1 }), goal: { reached: true, limits: [] } });
    renderSection('sheds');
    expect(await screen.findByText(/1 shed of 60 m × 7\.6 m holds your 6,000 birds\./)).toBeInTheDocument();
  });
});
