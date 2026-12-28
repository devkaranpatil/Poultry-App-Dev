import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
// First of the app's own, because it mocks the service the others use.
import { calc, middle, PUNE, renderFarm } from './helpers/renderFarm';
import { translate } from '@/context/I18nContext';
import { messages } from '@/i18n/messages';
import { saveDraft } from '@/lib/configPersistence';
import { applyActions, patchActions, type FarmAction } from '@/lib/farmActions';
import { renumberedHouses } from '@/lib/farmLand';
import { saveOpenFarm } from '@/lib/openFarm';
import { normalizeFarmConfig, type FarmConfig } from '@/types/farm';
import type { ManagedFarm } from '@/services/manager.service';
import { sampleResult } from './helpers/poultryResult';

const en = (key: string, vars?: Record<string, string | number>) => translate('en', key, vars);
const house = (id: string, extra: object = {}) => ({ ...PUNE, id, prices: {}, ...extra }) as never;
const TWO: FarmConfig = normalizeFarmConfig({ ...PUNE, others: [house('h2')] });

const after = (config: FarmConfig, ...actions: FarmAction[]) => {
  const result = applyActions({ config, assumptions: {} as never, loanTerms: {} as never }, actions);
  if (!result.ok) throw new Error(result.refusal.reason);
  return result.farm.config;
};
const changed = (config: FarmConfig, ...actions: FarmAction[]) => renumberedHouses(config, after(config, ...actions));

describe('which houses get new shed numbers', () => {
  it('the later houses of the same bird, when an earlier one gets more or fewer sheds', () => {
    expect(changed(TWO, { action: 'sheds', to: 2 })).toEqual(['h2']);
    const wide = after(TWO, { action: 'sheds', to: 3 });
    expect(changed(wide, { action: 'sheds', to: 1 })).toEqual(['h2']);
  });

  it('none for the last house, nor the changed house itself', () => {
    expect(changed(after(TWO, { action: 'openHouse', to: 'h2' }), { action: 'sheds', to: 4 })).toEqual([]);
  });

  it('the later ones when a house is taken away, none when one is added or another is opened', () => {
    expect(changed(TWO, { action: 'removeHouse', to: 'h1' })).toEqual(['h2']);
    expect(changed(TWO, { action: 'removeHouse', to: 'h2' })).toEqual([]);
    expect(changed(TWO, { action: 'addHouse', to: 'broiler' })).toEqual([]);
    expect(changed(TWO, { action: 'openHouse', to: 'h2' })).toEqual([]);
  });

  it('when an earlier house changes bird, to leave or to join the later one', () => {
    expect(changed(TWO, ...patchActions({ birdType: 'desi' }))).toEqual(['h2']);
    const mixed = normalizeFarmConfig({ ...PUNE, birdType: 'desi', housingSystem: 'backyard', others: [house('h2')] });
    expect(changed(mixed, ...patchActions({ birdType: 'broiler' }))).toEqual(['h2']);
  });

  it('the same houses again when the change is undone', () => {
    const more = after(TWO, { action: 'sheds', to: 2 });
    expect(renumberedHouses(more, TWO)).toEqual(['h2']);
  });
});

const FARM = '3f1c2b7a-0d6e-4f0a-9c55-1a2b3c4d5e6f';
type Flock = ManagedFarm['flocks'][number];
const flock = { id: 'f1', birdType: 'broiler', shedNo: 2, closedOn: null } as Flock;
const managed = (flocks: Flock[]): ManagedFarm => ({ today: '2026-12-28', kinds: [{ birdType: 'broiler', sheds: 2, eggs: false }], flocks, workers: [], stock: [], alerts: [] });
let server: ManagedFarm | null = null;

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.assistant.voice', 'off');
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
  server = managed([flock]);
  vi.stubGlobal('fetch', vi.fn(async (input: string) => {
    if (!/\/api\/manager/.test(String(input))) return new Response(JSON.stringify({ success: true }), { status: 200 });
    if (!server) throw new Error('offline');
    return new Response(JSON.stringify({ success: true, manager: server }), { status: 200 });
  }));
});

const open = async (signedIn = true) => {
  saveDraft(TWO);
  if (signedIn) saveOpenFarm({ id: FARM, owner: null, onServer: true, updatedAt: '2026-12-28T00:00:00Z', dirty: false, name: 'Pune', config: TWO, assumptions: {}, loanTerms: null });
  renderFarm('/farm', { signedIn });
  await screen.findByTestId('viewer', {}, { timeout: 3000 });
  await act(async () => new Promise((done) => setTimeout(done, 50)));
};
const part = (name: string) => fireEvent.click(within(screen.getByRole('group', { name: 'Parts of the farm' })).getByRole('button', { name }));
const sheds = (value: string) => {
  const input = screen.getByRole('spinbutton', { name: 'Number of sheds' });
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
};
const note = () => screen.queryByTestId('renumbered');
const WORDS = en('land.screen.renumbered', { houses: 'House 2' });

describe('the line about new shed numbers', () => {
  it('shows in the open part while a flock is running, and goes when closed', async () => {
    await open();
    part('Size');
    expect(note()).toBeNull();
    sheds('2');
    expect(note()).toHaveTextContent(WORDS);
    expect(within(screen.getByTestId('part-editor')).getByTestId('renumbered')).toBeInTheDocument();
    expect(note()!.closest('[aria-live="polite"]')).not.toBeNull();
    fireEvent.click(within(note()!).getByRole('button', { name: en('farm3d.close') }));
    expect(note()).toBeNull();
  });

  it('goes at the next change, and does not come with its undo', async () => {
    await open();
    part('Size');
    sheds('2');
    await act(async () => void middle.act!([{ action: 'openHouse', to: 'h2' }]));
    expect(note()).toBeNull();
    await act(async () => void middle.act!([{ action: 'openHouse', to: 'h1' }]));
    sheds('3');
    expect(note()).not.toBeNull();
    fireEvent.click(screen.getByTestId('viewport-undo'));
    expect(note()).toBeNull();
  });

  it('also shows for a change made with no part open (by the guide)', async () => {
    await open();
    await act(async () => void middle.act!([{ action: 'sheds', to: 2 }]));
    expect(note()).toHaveTextContent(WORDS);
    expect(screen.getByTestId('farm-picture').contains(note())).toBe(false);
  });

  it.each([
    ['no flock is running', () => (server = managed([{ ...flock, closedOn: '2026-12-01' }]))],
    ['the flocks are of another bird', () => (server = managed([{ ...flock, birdType: 'desi' }]))],
  ])('stays away when %s', async (_, set) => {
    set();
    await open();
    part('Size');
    sheds('2');
    expect(note()).toBeNull();
  });

  it('shows when the flocks could not be read', async () => {
    server = null;
    await open();
    part('Size');
    sheds('2');
    expect(note()).toHaveTextContent(WORDS);
  });

  it('stays away for a visitor, who has no daily work', async () => {
    await open(false);
    part('Size');
    sheds('2');
    expect(note()).toBeNull();
  });

  it('asks the server for nothing of its own', async () => {
    await open();
    const asked = () => vi.mocked(fetch).mock.calls.filter(([url]) => /\/api\/manager/.test(String(url))).length;
    const before = asked();
    part('Size');
    sheds('2');
    await waitFor(() => expect(note()).not.toBeNull());
    expect(asked()).toBe(before);
  });

  it('has its words in all three languages', () => {
    for (const locale of ['en', 'hi', 'mr'] as const) expect(messages[locale]['land.screen.renumbered']).toContain('{houses}');
  });
});

describe('the line after a house is taken away', () => {
  it('says which house it was before, as the numbers move up', async () => {
    await open();
    await act(async () => void middle.act!([{ action: 'removeHouse', to: 'h1' }]));
    expect(note()).toHaveTextContent(en('land.screen.renumbered', { houses: en('land.screen.wasHouse', { now: 'House 1', was: 'House 2' }) }));
    expect(note()).toHaveTextContent('House 1 (before: House 2)');
  });
});
