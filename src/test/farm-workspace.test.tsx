import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildShareUrl, loadDraft, saveDraft } from '@/lib/configPersistence';
import { legacyVisualizerTarget, pathForStep } from '@/lib/farmPaths';
import { sampleResult } from './helpers/poultryResult';
import { currentPath } from './helpers/locationPath';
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

  it('opens the shed with nothing over it, and its size with every size and the siting rules', async () => {
    saveDraft(PUNE);
    renderFarm('/farm');
    expect(await screen.findByTestId('viewer', {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByTestId('part-editor')).toBeNull();
    fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name: 'Size' }));
    expect(currentPath()).toBe('/farm/sheds');
    const editor = screen.getByTestId('part-editor');
    for (const name of ['Length (m)', 'Width (m)', 'Eaves (m)', 'Ridge (m)', 'Number of sheds']) expect(within(editor).getByRole('spinbutton', { name })).toBeInTheDocument();
    expect(await screen.findByTestId('siting-checklist')).toBeInTheDocument();
  });

  it('opens the part an address names', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/feed');
    expect(await screen.findByTestId('part-editor', {}, { timeout: 3000 })).toHaveAttribute('data-part', 'feeding');
    await waitFor(() => expect(middle.part).toBe('feeding'));
  });

  it('shows what the water needs, with nothing to choose', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/water');
    const editor = await screen.findByTestId('part-editor', {}, { timeout: 3000 });
    expect((await within(editor).findAllByText('Show details'))[0]).toBeInTheDocument();
    expect(within(editor).queryByRole('radio')).toBeNull();
    expect(within(editor).queryByRole('spinbutton')).toBeNull();
  });

  it('opens a part clicked on the model', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/sheds');
    // The 3D view is lazy: wait until it has mounted and handed over its select, or the click is lost.
    await screen.findByTestId('viewer', {}, { timeout: 3000 });
    act(() => middle.select!('feeding'));
    expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'feeding');
    expect(currentPath()).toBe('/farm/feed');
  });

  it('starts from the recommended shed and asks for the place next', async () => {
    renderFarm('/farm');
    fireEvent.click(await screen.findByRole('button', { name: /Use recommended/i }, { timeout: 3000 }));
    expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'climate');
    fireEvent.change(screen.getByRole('combobox', { name: 'State' }), { target: { value: 'Maharashtra' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'District' }), { target: { value: 'Pune' } });
    expect(await screen.findByTestId('money-card', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('invites a start on a brand-new farm instead of listing faults, and saves no draft (audit F13)', async () => {
    renderFarm('/farm');
    expect(await screen.findByText(/Start from the recommended shed/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Parts of the farm' })).toBeInTheDocument();
    expect(calc).not.toHaveBeenCalled();
    await new Promise((resolve) => setTimeout(resolve, 400)); // past the draft save's debounce
    expect(loadDraft()).toBeNull();
  });

  it('keeps the controls on an unfinished farm and says what is missing', async () => {
    saveDraft({ ...PUNE, district: '' });
    renderFarm('/farm');
    expect(await screen.findByText(/Finish your shed first/, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Parts of the farm' })).toBeInTheDocument();
    expect(calc).not.toHaveBeenCalled();
  });

  it('is ready again when a new state is taken back', async () => {
    saveDraft(PUNE);
    renderFarm('/farm');
    await screen.findByTestId('viewer', {}, { timeout: 3000 });
    act(() => middle.edit!({ state: 'Kerala' }));
    expect(await screen.findByText(/Finish your shed first/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(middle.config).toMatchObject({ state: 'Maharashtra', district: 'Pune' });
    expect(screen.queryByText(/Finish your shed first/)).toBeNull();
  });

  it('sends old designer and site addresses to the size of the shed, and Money to the Cost tab', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/design');
    expect(await screen.findByRole('heading', { level: 2, name: 'Size' }, { timeout: 3000 })).toBeInTheDocument();
    cleanup();
    renderFarm('/farm/sheds/site');
    expect(await screen.findByRole('heading', { level: 2, name: 'Size' }, { timeout: 3000 })).toBeInTheDocument();
    cleanup();
    saveDraft(PUNE);
    renderFarm('/demo/money');
    expect(await screen.findByTestId('step-cost', {}, { timeout: 3000 })).toBeInTheDocument();
  });

  it('keeps a demo visitor under /demo', async () => {
    renderFarm('/demo/water');
    const [nav] = await screen.findAllByRole('navigation', { name: 'Farm pages' }, { timeout: 3000 });
    for (const link of within(nav).getAllByRole('link')) expect(link.getAttribute('href')).toMatch(/^\/demo(\/|$)/);
  });

  it('keeps the controls while the figures load', async () => {
    saveDraft(PUNE);
    calc.mockReturnValue(new Promise(() => {}));
    renderFarm('/farm/sheds');
    expect(await screen.findByTestId('part-editor', {}, { timeout: 3000 })).toHaveAttribute('data-part', 'size');
    expect(screen.getByRole('spinbutton', { name: 'Number of sheds' })).toBeInTheDocument();
  });

  it('keeps a typed flock size and its input when the figures arrive before the input loses focus', async () => {
    saveDraft(PUNE);
    let finish!: (value: Awaited<ReturnType<typeof calc>>) => void;
    calc.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderFarm('/farm/sheds');
    const flock = await screen.findByRole('spinbutton', { name: 'Birds' }, { timeout: 3000 });
    expect(screen.queryByTestId('money-card')).toBeNull();
    flock.focus();
    fireEvent.change(flock, { target: { value: '5000' } });

    await act(async () => finish({ ...sampleResult(), shedCount: 2, sections: farmSummary().sections, monthlyProfitInr: -12000 }));
    await screen.findByTestId('money-card', {}, { timeout: 3000 });

    const after = screen.getByRole('spinbutton', { name: 'Birds' });
    expect(after).toBe(flock);
    expect(after).toHaveValue(5000);
    expect(document.activeElement).toBe(flock);
  });

  it('keeps the controls mounted when an unfinished farm becomes ready', async () => {
    // A ridge no higher than the eaves leaves the shed unfinished; raising it from the controls finishes it.
    saveDraft({ ...PUNE, ridgeHeight: PUNE.eavesHeight });
    renderFarm('/farm/sheds');
    expect(await screen.findByText(/Finish your shed first/, {}, { timeout: 3000 })).toBeInTheDocument();
    const panel = screen.getByTestId('part-editor');
    const ridge = document.getElementById('size-ridgeHeight') as HTMLInputElement;
    fireEvent.change(ridge, { target: { value: String(PUNE.eavesHeight + 1) } });
    fireEvent.blur(ridge);

    await screen.findByTestId('money-card', {}, { timeout: 3000 });
    expect(screen.queryByText(/Finish your shed first/)).toBeNull();
    expect(screen.getByTestId('part-editor')).toBe(panel);
    expect(document.getElementById('size-ridgeHeight')).toBe(ridge);
  });

  it('keeps the controls and offers Retry in the place of the money after a calculation error', async () => {
    saveDraft(PUNE);
    calc.mockRejectedValue(new Error('network'));
    renderFarm('/farm/sheds');
    expect(await screen.findByRole('button', { name: 'Retry' }, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.queryByTestId('money-card')).toBeNull();
    expect(screen.getByTestId('part-editor')).toBeInTheDocument();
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

  it('sends an unknown address to the farm', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/nonsense');
    await screen.findByTestId('viewer', {}, { timeout: 3000 });
    expect(currentPath()).toBe('/farm');
  });

  it('sends a demo visitor with a project id to the demo farm, not the farm-open page', async () => {
    renderFarm('/demo/2f1c5f7e-8a7b-4c1d-9e2f-3a4b5c6d7e8f');
    await screen.findByTestId('viewer', {}, { timeout: 3000 });
    expect(currentPath()).toBe('/demo');
  });

  it("keeps a share link's setup when an old designer address is redirected", async () => {
    const search = new URL(buildShareUrl(PUNE, 'http://localhost')).search;
    window.history.replaceState(null, '', '/farm/design' + search);
    renderFarm('/farm/design' + search);
    expect(await screen.findByRole('heading', { level: 2, name: 'Size' }, { timeout: 3000 })).toBeInTheDocument();
    expect(await screen.findByText('Pune, Maharashtra')).toBeInTheDocument();
    window.history.replaceState(null, '', '/');
  });
});
