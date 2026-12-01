import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildShareUrl, saveDraft } from '@/lib/configPersistence';
import { legacyVisualizerTarget, pathForStep } from '@/lib/farmPaths';
import { sampleResult } from './helpers/poultryResult';
import { farmSummary } from './helpers/farmSummary';
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  calc.mockResolvedValue({ ...sampleResult(), shedCount: 2, sections: farmSummary().sections, monthlyProfitInr: -12000 });
});

describe('/farm', () => {
  it('maps every step to its /farm path', () => {
    expect(pathForStep('design')).toBe('/farm/sheds');
    expect(pathForStep('site')).toBe('/farm/sheds');
    expect(pathForStep('cost')).toBe('/farm/money/cost');
    expect(pathForStep('report')).toBe('/farm/money/report');
  });
  it('maps every step under the demo base too', () => {
    expect(pathForStep('cost', '/demo')).toBe('/demo/money/cost');
    expect(pathForStep('site', '/demo')).toBe('/demo/sheds');
    expect(pathForStep('design', '/demo')).toBe('/demo/sheds');
  });

  it('sends an old /visualizer address to the same place on /farm, keeping a share link', () => {
    expect(legacyVisualizerTarget('')).toBe('/farm');
    expect(legacyVisualizerTarget('?step=cost')).toBe('/farm/money/cost');
    expect(legacyVisualizerTarget('?step=design&setup=abc')).toBe('/farm/sheds?setup=abc');
    expect(legacyVisualizerTarget('?setup=abc')).toBe('/farm?setup=abc');
    expect(legacyVisualizerTarget('?step=nonsense&setup=abc')).toBe('/farm?setup=abc');
  });

  it('sends an old ?step= address on the farm home to that screen', async () => {
    renderFarm('/demo?step=cost');
    expect(await screen.findByTestId('step-cost', {}, { timeout: 3000 })).toBeInTheDocument();
  });
  it('says in the header when the figures are up to date', async () => {
    saveDraft(PUNE);
    renderFarm('/farm');
    await waitFor(() => expect(screen.getByTestId('calc-status')).toHaveTextContent('Up to date'), { timeout: 3000 });
  });

  it('opens Sheds & land beside the 3D model, with the shed controls, the siting rules and the section list', async () => {
    saveDraft(PUNE);
    renderFarm('/farm');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('viewer')).toBeInTheDocument();
    expect(screen.getByRole('spinbutton', { name: 'Number of sheds' })).toBeInTheDocument();
    expect(await screen.findByTestId('siting-checklist')).toBeInTheDocument();
    expect(middle.view).toBe('auto');
    expect(within(screen.getByRole('navigation', { name: 'Farm sections' })).getByRole('link', { name: /Water/ })).toHaveAttribute('href', '/farm/water');
  });

  it('opens a section with its own controls and points the camera at it', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/feed');
    expect(await screen.findByRole('heading', { level: 1, name: 'Feed & calcium' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'feeding');
    expect(middle.view).toBe('focus-feeding');
  });

  it('shows no designer controls in Water', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/water');
    expect(await screen.findByRole('heading', { level: 1, name: 'Water' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByTestId('properties-panel')).toBeNull();
  });

  it('opens the section of a part clicked on the model', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/sheds');
    await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 });
    // The 3D panel is lazy: wait until it has mounted and handed over its select, or the click is lost.
    await waitFor(() => expect(middle.select).toBeTypeOf('function'), { timeout: 3000 });
    act(() => middle.select!('feeding'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Feed & calcium' }, { timeout: 3000 })).toBeInTheDocument();
  });

  it('moves to Climate when "Use recommended" asks for the location', async () => {
    renderFarm('/farm/sheds');
    fireEvent.click(await screen.findByRole('button', { name: /Use recommended/i }, { timeout: 3000 }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Climate' })).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'State' })).toBeInTheDocument();
  });

  it('keeps the controls on an unfinished farm and says what is missing', async () => {
    renderFarm('/farm');
    expect(await screen.findByText(/Finish your shed first/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
    expect(calc).not.toHaveBeenCalled();
  });

  it('sends old designer and site addresses to Sheds & land, and Money to the Cost tab', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/design');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    cleanup();
    renderFarm('/farm/sheds/site');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    cleanup();
    saveDraft(PUNE);
    renderFarm('/demo/money');
    expect(await screen.findByTestId('step-cost', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('keeps a demo visitor under /demo on the section list', async () => {
    renderFarm('/demo/water');
    const nav = await screen.findByRole('navigation', { name: 'Farm sections' }, { timeout: 3000 });
    for (const link of within(nav).getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^\/demo\//);
  });

  it('keeps the section title and controls while the figures load', async () => {
    saveDraft(PUNE);
    calc.mockReturnValue(new Promise(() => {}));
    renderFarm('/farm/sheds');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
  });

  it('keeps the controls and offers Retry after a calculation error', async () => {
    saveDraft(PUNE);
    calc.mockRejectedValue(new Error('network'));
    renderFarm('/farm/sheds');
    expect(await screen.findByRole('button', { name: 'Try again' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByTestId('properties-panel')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: 'Sheds & land' })).toBeInTheDocument();
  });

  it('goes to the next money screen with Next', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/money/cost');
    fireEvent.click(await screen.findByRole('button', { name: /^Next:/ }, { timeout: 3000 }));
    expect(await screen.findByTestId('step-earnings', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('sends an unknown money screen to the Cost tab', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/money/nonsense');
    expect(await screen.findByTestId('step-cost', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('sends an unknown section to the farm', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/nonsense');
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
  });

  it('sends a demo visitor with a project id to the demo farm, not the farm-open page', async () => {
    renderFarm('/demo/2f1c5f7e-8a7b-4c1d-9e2f-3a4b5c6d7e8f');
    expect(await screen.findByRole('navigation', { name: 'Farm sections' }, { timeout: 3000 })).toBeInTheDocument();
  });

  it("keeps a share link's setup when an old designer address is redirected", async () => {
    const search = new URL(buildShareUrl(PUNE, 'http://localhost')).search;
    window.history.replaceState(null, '', '/farm/design' + search);
    renderFarm('/farm/design' + search);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sheds & land' }, { timeout: 3000 })).toBeInTheDocument();
    expect(await screen.findByText('Pune, Maharashtra')).toBeInTheDocument();
    window.history.replaceState(null, '', '/');
  });
});
