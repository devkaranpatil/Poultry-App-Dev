import { existsSync } from 'node:fs';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SectionIndex } from '@/components/landing/SectionIndex';
import { ReportSheet } from '@/components/landing/ReportSheet';
import { dawnCapable } from '@/components/landing/dawn/dawnCapable';
import { DawnStory } from '@/components/landing/DawnStory';
import { Photo } from '@/components/media/Photo';
import { BIRD_PHOTO, PHOTO_SECTIONS } from '@/components/media/sectionPhotos';
import { SECTION_ORDER } from '@/components/farm/sections/sectionContent';
import { FarmBoard } from '@/components/start/FarmBoard';
import { I18nProvider } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { hi } from '@/i18n/messages.hi';
import { mr } from '@/i18n/messages.mr';
import { EMPTY_ANSWERS } from '@/lib/startAnswers';

const show = (ui: React.ReactElement) => render(<MemoryRouter><I18nProvider>{ui}</I18nProvider></MemoryRouter>);
beforeEach(() => window.localStorage.setItem('farm.locale', 'en'));

describe('what the site says about the AI and farm data', () => {
  it.each([['en', messages.en], ['hi', hi], ['mr', mr]])('names who receives the question, as the privacy policy does (%s)', (_locale, words) => {
    for (const key of ['landing.faq4A', 'privacy.shareBody']) {
      expect(words[key]).toContain('Groq');
      expect(words[key]).toContain('NVIDIA');
    }
  });
  it('no longer claims that nothing leaves our server', () => {
    expect(Object.values(messages.en).filter((text) => /not sent to any outside|runs on our own server/i.test(text))).toEqual([]);
  });
});

describe('photos', () => {
  it('shows hens on litter, not cages, for a floor-kept layer farm', () => {
    expect(BIRD_PHOTO['layer-floor']).toBe('layers-litter');
    expect(BIRD_PHOTO['layer-cage']).toBe('layer-cages');
  });
  it('has both stored sizes of every photo it names', () => {
    for (const name of [...Object.values(BIRD_PHOTO), 'land-above', 'hen-path', 'shed-golden-hour', 'shed-interior'] as const) {
      const { container, unmount } = render(<Photo name={name as never} alt="" sizes="100vw" />);
      const files = container.querySelector('img')!.srcset.split(', ').map((part) => part.split(' ')[0]);
      expect(files).toHaveLength(2);
      for (const file of files) expect(existsSync(`public${file}`), file).toBe(true);
      unmount();
    }
  });
});

describe('home page parts', () => {
  it('links each of the seven sections, in the farm’s order, to the demo farm', () => {
    expect(PHOTO_SECTIONS).toEqual(SECTION_ORDER);
    show(<SectionIndex />);
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(SECTION_ORDER.map((id) => `/demo/${id}`));
  });
  it('draws the report with its real headings and no made-up figures', () => {
    show(<ReportSheet />);
    const sheet = screen.getByTestId('report-sheet');
    expect(within(sheet).getAllByRole('listitem')).toHaveLength(6);
    expect(sheet.textContent).not.toMatch(/\d/);
  });
});

describe('the 3D home scene', () => {
  const steps = [{ title: 'One', desc: 'a' }, { title: 'Two', desc: 'b' }];
  it('is not offered without WebGL 2, and the still picture and steps are shown', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: true, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    expect(dawnCapable()).toBe(false);
    show(<DawnStory title="How" steps={steps} hero={<h1>Hero</h1>} />);
    expect(screen.getByTestId('dawn-still')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Two' })).toBeInTheDocument();
    expect(document.getElementById('how-it-works')).not.toBeNull();
    vi.unstubAllGlobals();
  });
  it('is not offered on small screens or with reduced motion', () => {
    vi.stubGlobal('WebGL2RenderingContext', class {});
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    expect(dawnCapable()).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('the farm board', () => {
  it('fills in with each answer, leaves out a wrong number, and goes back to a question', () => {
    const onGo = vi.fn();
    const answers = { ...EMPTY_ANSWERS, goal: 'eggs' as const, layerHousing: 'floor' as const, birds: '-5', budget: '500000', state: 'Maharashtra', district: 'Pune' };
    show(<FarmBoard answers={answers} step="goals" onGo={onGo} />);
    expect(screen.getByText('Eggs, On the floor')).toBeInTheDocument();
    expect(screen.getByText('₹5 lakh')).toBeInTheDocument();
    expect(screen.queryByText(/-5|5 birds/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Place: Pune, Maharashtra. Change' }));
    expect(onGo).toHaveBeenCalledWith('place');
    // The question being asked is not a way back to itself.
    expect(screen.queryByRole('button', { name: /Money to invest/ })).toBeNull();
  });
});
