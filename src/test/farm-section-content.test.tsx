import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider } from '@/context/I18nContext';
import { SectionPage } from '@/components/farm/sections/SectionPage';
import { SectionRail } from '@/components/farm/sections/SectionRail';
import type { SectionId } from '@/types/plan';
import { farmSummary } from './helpers/farmSummary';

const show = (sectionId: SectionId, plan = farmSummary()) =>
  render(
    <MemoryRouter>
      <I18nProvider>
        <SectionPage plan={plan} basePath="/start/farm" sectionId={sectionId} />
      </I18nProvider>
    </MemoryRouter>
  );

beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

describe('a farm section', () => {
  it('shows the parts for Water, with its share of the total cost and its unverified source', () => {
    show('water');
    expect(screen.getByRole('heading', { level: 1, name: 'Water' })).toBeInTheDocument();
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

  it('says "Not yet sourced" for missing figures instead of a blank or NaN', () => {
    show('feed');
    const need = screen.getByRole('region', { name: 'What you need' });
    expect(within(need).getByText('Calcium and shell grit').nextSibling).toHaveTextContent('Not yet sourced');
    expect(document.body.textContent).not.toMatch(/NaN|undefined/);
  });

  it('lists the biosecurity tips under Chickens & health, and the orientation under Climate', () => {
    const view = show('chickens');
    const how = screen.getByRole('region', { name: 'How to do it' });
    expect(within(how).getByText(/footbath with disinfectant/)).toBeInTheDocument();
    expect(screen.getByText('You keep 6,000 birds; plan for about 5% of each batch to die.')).toBeInTheDocument();
    view.unmount();

    show('climate');
    const climateHow = screen.getByRole('region', { name: 'How to do it' });
    expect(within(climateHow).getByText(/east to west/)).toBeInTheDocument();
    expect(screen.getByText('April, May are the months to plan cooling for.')).toBeInTheDocument();
  });

  it('shows every cost line under Money, and a manure page without a cost', () => {
    const view = show('money');
    const cost = screen.getByRole('region', { name: 'All costs' });
    expect(within(cost).getByText('Shed (civil work)')).toBeInTheDocument();
    expect(within(cost).getByText('Labour')).toBeInTheDocument();
    expect(screen.getByText(/loses about/)).toBeInTheDocument();
    view.unmount();

    show('manure');
    expect(screen.getByText('No building cost for this section.')).toBeInTheDocument();
    expect(screen.getByText('The manure figure for this bird is not yet sourced.')).toBeInTheDocument();
  });
});

describe('singular wording and missing figures', () => {
  const oneShed = () => {
    const one = farmSummary({ shedCount: 1 });
    one.sections = one.sections.map((s) =>
      s.id === 'sheds' ? { ...s, quantities: { ...s.quantities, shedCount: 1 } } : s.id === 'climate' ? { ...s, quantities: { ...s.quantities, hotMonths: ['APR'] } } : s
    );
    return one;
  };

  it('says 1 shed and 1 hot month, not 1 sheds', () => {
    render(
      <MemoryRouter>
        <I18nProvider>
          <SectionRail facts={oneShed()} base="/start/farm" active="water" layout="list" />
        </I18nProvider>
      </MemoryRouter>
    );
    expect(screen.getByRole('link', { name: /Sheds & land/ })).toHaveTextContent('1 shed, 912 m²');
    expect(screen.getByRole('link', { name: /Climate/ })).toHaveTextContent('1 hot month');
  });

  it('says 1 shed in the short sentence', () => {
    show('sheds', farmSummary({ shedCount: 1 }));
    expect(screen.getByText(/1 shed of 60 m × 7\.6 m holds your 6,000 birds\./)).toBeInTheDocument();
  });

  it('says "Not yet sourced" on the Money entry when the monthly profit is missing', () => {
    const base = farmSummary();
    const plan = farmSummary({ sections: base.sections.map((s) => (s.id === 'money' ? { ...s, quantities: { ...s.quantities, monthlyProfitInr: null } } : s)) });
    render(
      <MemoryRouter>
        <I18nProvider>
          <SectionRail facts={plan} base="/start/farm" active="water" layout="list" />
        </I18nProvider>
      </MemoryRouter>
    );
    const entry = screen.getByRole('link', { name: /Money/ });
    expect(entry).toHaveTextContent('Not yet sourced');
    expect(entry).not.toHaveTextContent('₹0');
  });
});
