import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { I18nProvider, translate } from '@/context/I18nContext';
import { SectionPage } from '@/components/farm/sections/SectionPage';
import { SectionRail } from '@/components/farm/sections/SectionRail';
import { calcToFacts } from '@/lib/planConfig';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const facts = calcToFacts(SAMPLE_CONFIG, sampleResult());
const IN_SHORT = translate('en', 'farm.part.short');
const wrap = (ui: React.ReactElement) =>
  render(
    <MemoryRouter>
      <I18nProvider>{ui}</I18nProvider>
    </MemoryRouter>
  );

beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

describe('a section as a panel beside the 3D model', () => {
  it('shows its controls after "In short", with no back link and no customise button', () => {
    wrap(<SectionPage plan={facts} sectionId="sheds" basePath="/farm" variant="panel" controls={<p>the shed controls</p>} onCustomise={() => {}} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Sheds & land' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'All sections' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Customise shed in 3D' })).toBeNull();
    const short = screen.getByRole('region', { name: IN_SHORT });
    expect(short.compareDocumentPosition(screen.getByText('the shed controls')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the full page as it was', () => {
    wrap(<SectionPage plan={facts} sectionId="sheds" basePath="/farm" onCustomise={() => {}} />);
    expect(screen.getByRole('link', { name: 'All sections' })).toHaveAttribute('href', '/farm');
  });
});

describe('the section list', () => {
  it('lists the seven sections with their figures, marks the open one, and sends Money to the Cost tab', () => {
    wrap(<SectionRail facts={facts} base="/demo" active="water" layout="list" />);
    const nav = screen.getByRole('navigation', { name: 'Farm sections' });
    expect(within(nav).getAllByRole('link')).toHaveLength(7);
    const water = within(nav).getByRole('link', { name: /Water/ });
    expect(water).toHaveAttribute('aria-current', 'page');
    expect(water).toHaveAttribute('href', '/demo/water');
    expect(within(nav).getByRole('link', { name: /Money/ })).toHaveAttribute('href', '/demo/money/cost');
  });

  it('shows the section names without figures while the farm is unfinished', () => {
    wrap(<SectionRail facts={null} base="/farm" active="sheds" layout="chips" />);
    expect(within(screen.getByRole('navigation', { name: 'Farm sections' })).getAllByRole('link')).toHaveLength(7);
  });
});
