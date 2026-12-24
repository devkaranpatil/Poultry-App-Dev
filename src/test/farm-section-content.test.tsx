import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider, translate } from '@/context/I18nContext';
import { shortSentence } from '@/components/farm/sections/sectionContent';
import { SectionFigures } from '@/components/farm/sections/SectionFigures';
import type { SectionId } from '@/types/plan';
import { farmSummary } from './helpers/farmSummary';

type T = Parameters<typeof shortSentence>[2];
const en: T = (key, vars) => translate('en', key, vars);
const sectionOf = (sectionId: SectionId, plan = farmSummary()) => plan.sections.find((each) => each.id === sectionId)!;
const show = (sectionId: SectionId, plan = farmSummary()) =>
  render(
    <I18nProvider>
      <p>{shortSentence(sectionOf(sectionId, plan), plan, en)}</p>
      <SectionFigures plan={plan} section={sectionOf(sectionId, plan)} sectionId={sectionId} />
    </I18nProvider>
  );

beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

describe('a farm section', () => {
  it('shows the parts for Water, with its share of the total cost and its unverified source', () => {
    show('water');
    expect(screen.getByText('Your birds drink about 2,820 litres a day, and up to 4,620 litres on hot days.')).toBeInTheDocument();
    const need = screen.getByRole('region', { name: 'What you need' });
    expect(within(need).getByText('Water a day in hot weather')).toBeInTheDocument();
    expect(within(need).getByText('180 m of drinker space')).toBeInTheDocument();
    const cost = screen.getByRole('region', { name: 'Cost for this section' });
    expect(within(cost).getByText('Borewell, tank and pipes')).toBeInTheDocument();
    expect(within(cost).getByText(/of your .* total/)).toBeInTheDocument();
    expect(screen.getByText(/Ontario OMAFRA/)).toBeInTheDocument();
    expect(screen.getAllByText(/not verified/).length).toBeGreaterThan(0);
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

describe('singular wording', () => {
  it('says 1 shed in the short sentence', () => {
    show('sheds', farmSummary({ shedCount: 1 }));
    expect(screen.getByText(/1 shed of 60 m × 7\.6 m holds your 6,000 birds\./)).toBeInTheDocument();
  });
});
