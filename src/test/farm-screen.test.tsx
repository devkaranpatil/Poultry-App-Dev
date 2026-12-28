import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flockSize } from '@/lib/flock';
import { formatINR, formatINRCompact } from '@/lib/format';
import { saveDraft } from '@/lib/configPersistence';
import { DIMENSION_LIMITS, type FarmConfig } from '@/types/farm';
import { currentPath } from './helpers/locationPath';
import { sampleResult } from './helpers/poultryResult';
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';

const birdsIn = (config: FarmConfig) =>
  flockSize({ length: config.length, width: config.width, birdType: config.birdType, housing: config.housingSystem, stockingDensity: config.stockingDensity })! * config.shedCount;
const yearOf = (config: FarmConfig) => sampleResult(config).returns.annualProfit;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  middle.broken = false;
  calc.mockImplementation(async (config) => sampleResult(config));
});

const open = async (path = '/farm', config = PUNE) => {
  saveDraft(config);
  renderFarm(path);
  await screen.findByTestId('money-card', {}, { timeout: 3000 });
  return screen.getByRole('group', { name: 'Parts of the farm' });
};

describe('the money over the shed', () => {
  it('shows the calculator\'s own year and cost, opens "Will it pay?", and nothing about a change yet', async () => {
    await open();
    const card = screen.getByTestId('money-card');
    expect(card).toHaveTextContent(formatINRCompact(Math.abs(yearOf(PUNE))));
    expect(card).toHaveTextContent(formatINRCompact(sampleResult(PUNE).cost.projectCost));
    expect(card).toHaveAttribute('href', '/farm/pay');
    expect(screen.queryByTestId('money-change')).toBeNull();
  });

  it('says what the changes did since the farm was opened, also after a visit to another page, until they are undone', async () => {
    calc.mockImplementation(async (config) => {
      const result = sampleResult(config);
      return { ...result, returns: { ...result.returns, annualProfit: config.length * -1000 } };
    });
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'More: Length (m)' }));
    await waitFor(() => expect(screen.getByTestId('money-change')).toHaveTextContent(`${formatINRCompact(1000)} worse than when opened`), { timeout: 3000 });
    fireEvent.click(screen.getByTestId('money-card'));
    await screen.findByRole('heading', { level: 1, name: /a year at these prices/ });
    fireEvent.click(screen.getAllByRole('link', { name: 'Farm' })[0]);
    expect(await screen.findByTestId('money-change')).toHaveTextContent('worse than when opened');
    fireEvent.click(await screen.findByRole('button', { name: /^Undo/ }));
    await waitFor(() => expect(screen.queryByTestId('money-change')).toBeNull(), { timeout: 3000 });
  });
});

describe('birds and length under the shed', () => {
  it('adds and takes away birds with the big buttons, over every shed', async () => {
    await open('/farm', { ...PUNE, shedCount: 3 });
    const birds = screen.getByRole('spinbutton', { name: 'Birds' });
    expect(birds).toHaveValue(birdsIn({ ...PUNE, shedCount: 3 }));
    const start = middle.config!.length;
    fireEvent.click(screen.getByRole('button', { name: 'More: Birds' }));
    expect(middle.config!.length).toBeGreaterThan(start);
    expect(birds).toHaveValue(birdsIn(middle.config!));
    fireEvent.click(screen.getByRole('button', { name: 'Less: Birds' }));
    expect(birdsIn(middle.config!)).toBeLessThanOrEqual(birdsIn({ ...PUNE, shedCount: 3 }));
    expect(screen.getByTestId('sheds-like-this')).toHaveTextContent('3 sheds like this');
  });

  it('shows the birds the shed really holds after a number between two sizes is typed', async () => {
    await open();
    const birds = screen.getByRole('spinbutton', { name: 'Birds' });
    fireEvent.change(birds, { target: { value: String(birdsIn(PUNE) + 1) } });
    fireEvent.blur(birds);
    await waitFor(() => expect(birds).toHaveValue(birdsIn(middle.config!)));
  });

  it('stops at the longest shed', async () => {
    await open();
    const birds = screen.getByRole('spinbutton', { name: 'Birds' });
    fireEvent.change(birds, { target: { value: '99999999' } });
    fireEvent.blur(birds);
    expect(middle.config!.length).toBe(DIMENSION_LIMITS.length.max);
    expect(screen.getByRole('button', { name: 'More: Birds' })).toBeDisabled();
  });
});

describe('one part at a time', () => {
  it('opens the fourteen parts one after the other, and closes on a second tap or Escape', async () => {
    const parts = await open();
    const buttons = within(parts).getAllByRole('button');
    expect(buttons).toHaveLength(14);
    for (const button of buttons) {
      fireEvent.click(button);
      expect(screen.getAllByTestId('part-editor')).toHaveLength(1);
      expect(within(screen.getByTestId('part-editor')).getAllByRole('heading', { level: 2 })[0]).toHaveTextContent(button.textContent!);
      expect(button).toHaveAttribute('aria-pressed', 'true');
    }
    fireEvent.click(buttons[13]);
    expect(screen.queryByTestId('part-editor')).toBeNull();
    expect(currentPath()).toBe('/farm');
    fireEvent.click(buttons[2]);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Close' }), { key: 'Escape' });
    expect(screen.queryByTestId('part-editor')).toBeNull();
    expect(document.activeElement).toBe(buttons[2]);
  });

  it('changes the farm, and Undo takes it back', async () => {
    const parts = await open();
    fireEvent.click(within(parts).getByRole('button', { name: 'Roof' }));
    fireEvent.click(within(screen.getByTestId('part-editor')).getByRole('radio', { name: 'Monitor' }));
    await waitFor(() => expect(calc.mock.lastCall?.[0].roofType).toBe('monitor'), { timeout: 3000 });
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(middle.config!.roofType).toBe(PUNE.roofType);
  });

  it('sets the floor space for a bird, and gives the norm back', async () => {
    await open('/farm/sheds');
    const space = screen.getByRole('spinbutton', { name: /Floor space/ });
    const before = birdsIn(PUNE);
    fireEvent.change(space, { target: { value: '2' } });
    fireEvent.blur(space);
    expect(middle.config!.stockingDensity).toBe(2);
    expect(birdsIn(middle.config!)).toBeLessThan(before);
    fireEvent.click(screen.getByRole('button', { name: /norm/i }));
    expect(middle.config!.stockingDensity).toBeNull();
  });

  it('warns about an open shed that is too wide', async () => {
    await open('/farm/sheds', { ...PUNE, width: 12 });
    expect(within(screen.getByTestId('part-editor')).getByRole('note')).toBeInTheDocument();
  });

  it('offers the cage levels only for caged layers, and no contract for layers', async () => {
    await open('/farm/chickens', { ...PUNE, birdType: 'layer-cage' });
    fireEvent.click(within(screen.getByRole('radiogroup', { name: /tiers/i })).getAllByRole('radio')[2]);
    expect(middle.config!.cageTiers).toBe(4);
    expect(within(screen.getByRole('radiogroup', { name: /model/i })).getAllByRole('radio')[1]).toBeDisabled();
  });
});

describe('without 3D', () => {
  it('shows a still drawing, and the parts, the numbers and Undo still work', async () => {
    middle.broken = true;
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const parts = await open();
    expect(await screen.findByRole('img', { name: /shed|farm/i })).toBeInTheDocument();
    const length = screen.getByRole('spinbutton', { name: 'Length (m)' });
    fireEvent.click(screen.getByRole('button', { name: 'More: Length (m)' }));
    expect(length).toHaveValue(PUNE.length + 1);
    fireEvent.click(screen.getByRole('button', { name: /^Undo/ }));
    expect(length).toHaveValue(PUNE.length);
    fireEvent.click(within(parts).getByRole('button', { name: 'Roof' }));
    expect(screen.getByTestId('part-editor')).toBeInTheDocument();
    error.mockRestore();
  });
});

describe('"Will it pay?"', () => {
  it('answers with the calculator\'s own yearly figure, and leads to the details under the same farm', async () => {
    saveDraft(PUNE);
    renderFarm('/farm/pay');
    const heading = await screen.findByRole('heading', { level: 1, name: /a year at these prices/ }, { timeout: 3000 });
    expect(heading).toHaveTextContent(formatINR(Math.abs(yearOf(PUNE))));
    expect(screen.getByRole('link', { name: /How much money do I need/ })).toHaveAttribute('href', '/farm/money/cost');
  });

  it('says so and offers a retry when the figures cannot be worked out', async () => {
    calc.mockRejectedValue(new Error('offline'));
    saveDraft(PUNE);
    renderFarm('/farm/pay');
    expect(await screen.findByRole('button', { name: /try again|retry/i }, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});

it('folds the failure to one short line while a part is open, so Retry stays in the picture', async () => {
  calc.mockRejectedValue(new Error('offline'));
  saveDraft(PUNE);
  renderFarm('/farm/sheds');
  const card = await screen.findByRole('alert', {}, { timeout: 5000 });
  expect(card).toHaveTextContent("Couldn't update");
  expect(within(card).getByRole('button', { name: /retry|try again/i })).toBeInTheDocument();
});

it('explains the chosen option, with its price and source', async () => {
  const parts = await open();
  fireEvent.click(within(parts).getByRole('button', { name: 'Side walls' }));
  const editor = screen.getByTestId('part-editor');
  expect(editor).toHaveTextContent('included in the NABARD rate');
  fireEvent.click(within(editor).getByRole('radio', { name: 'Mesh, automatic curtains' }));
  expect(editor).toHaveTextContent('about Rs 600 a metre of wall (verify)');
});

it('keeps offering the recommended sizes after the place is chosen first, and keeps the place', async () => {
  renderFarm('/farm/climate');
  const editor = await screen.findByTestId('part-editor', {}, { timeout: 3000 });
  fireEvent.change(within(editor).getByRole('combobox', { name: 'State' }), { target: { value: 'Maharashtra' } });
  fireEvent.change(within(editor).getByRole('combobox', { name: 'District' }), { target: { value: 'Pune' } });
  // Still nobody's shed: no 3D, no figures.
  expect(screen.queryByTestId('viewer')).toBeNull();
  expect(screen.queryByTestId('money-card')).toBeNull();
  fireEvent.click(within(editor).getByRole('button', { name: 'Use recommended' }));
  expect(await screen.findByTestId('money-card', {}, { timeout: 3000 })).toBeInTheDocument();
  expect(middle.config).toMatchObject({ length: PUNE.length, state: 'Maharashtra', district: 'Pune' });
});

it('keeps the keyboard on the screen when the recommended shed is taken', async () => {
  renderFarm('/farm');
  fireEvent.click(await screen.findByRole('button', { name: 'Use recommended' }, { timeout: 3000 }));
  expect(document.activeElement).toBe(document.getElementById('part-climate'));
});

it('says what is missing beside the open part too', async () => {
  saveDraft({ ...PUNE, district: '' });
  renderFarm('/farm/climate');
  const editor = await screen.findByTestId('part-editor', {}, { timeout: 3000 });
  expect(within(editor).getByRole('status')).toHaveTextContent(/Finish your shed first/);
  fireEvent.change(within(editor).getByRole('combobox', { name: 'District' }), { target: { value: 'Pune' } });
  expect(within(editor).queryByRole('status')).toBeNull();
});

it('draws no shed for an empty farm, so the camera is first set for the real one', async () => {
  // Load the 3D view once, so that its absence below is not just a slow download.
  await open();
  cleanup();
  window.localStorage.clear();
  renderFarm('/farm');
  const start = await screen.findByRole('button', { name: 'Use recommended' }, { timeout: 3000 });
  expect(screen.queryByTestId('viewer')).toBeNull();
  expect(screen.getByRole('img', { name: /poultry shed/ })).toBeInTheDocument();
  fireEvent.click(start);
  expect(await screen.findByTestId('viewer')).toBeInTheDocument();
  expect(middle.config!.length).toBe(PUNE.length);
});

it('offers the recommended shed on an empty farm opened at a part, as "Build it myself" does', async () => {
  renderFarm('/farm/sheds');
  const editor = await screen.findByTestId('part-editor', {}, { timeout: 3000 });
  fireEvent.click(within(editor).getByRole('button', { name: 'Use recommended' }));
  expect(screen.getByTestId('part-editor')).toHaveAttribute('data-part', 'climate');
  // Already where the place is chosen, it does not offer to go there.
  expect(screen.queryByRole('button', { name: 'Choose the place' })).toBeNull();
});

it('keeps the figures of a farm that was left unfinished off the screen', async () => {
  await open();
  act(() => middle.edit!({ state: 'Kerala' }));
  expect(await screen.findByText(/Finish your shed first/)).toBeInTheDocument();
  expect(screen.queryByTestId('money-card')).toBeNull();
});
