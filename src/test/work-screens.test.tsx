import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
// First of the app's own, because it mocks the service the others use.
import { calc, renderFarm } from './helpers/renderFarm';
import { JoinScreen, WorkerScreen } from '@/app/screens/work/WorkerScreens';
import { I18nProvider } from '@/context/I18nContext';
import { saveDraft } from '@/lib/configPersistence';
import { saveOpenFarm } from '@/lib/openFarm';
import { alertsByHouse, dayName, openDays } from '@/lib/work';
import { readPlace } from '@/lib/spokenAnswers';
import type { ManagedFarm, WorkerDay } from '@/services/manager.service';
import { SAMPLE_CONFIG, sampleResult } from './helpers/poultryResult';

const FARM = '3f1c2b7a-0d6e-4f0a-9c55-1a2b3c4d5e6f';
const source = { id: 'tnau-broiler-management', document: 'TNAU', url: 'https://agritech.tnau.ac.in', verified: true };
const flock: ManagedFarm['flocks'][number] = {
  id: 'f1', birdType: 'broiler', shedNo: 1, birdsPlaced: 1000, birdsNow: 996, deaths: 4, ageDays: 6, eggs: false, placedOn: '2026-12-18', closedOn: null, readyOn: '2027-01-29',
  days: [{ day: '2026-12-22', deaths: 4, feedKg: 40, eggs: null, note: 'Hot', by: 'Ramu' }],
  vaccinations: [
    { fromDay: 5, vaccine: 'RD F1', route: 'eye drop', from: '2026-12-23', to: '2026-12-25', doneOn: null, by: null },
    { fromDay: 14, vaccine: 'IBD', route: 'eye drop', from: '2027-01-01', to: '2027-01-01', doneOn: null, by: null },
  ],
  vaccinationSource: source,
};
const farm: ManagedFarm = {
  today: '2026-12-24', kinds: [{ birdType: 'broiler', sheds: 1, eggs: false }], flocks: [flock], workers: [],
  stock: [{ id: 's1', kind: 'feed', name: 'Feed', unit: 'kg', left: 80, lowAt: 100 }],
  alerts: [
    { id: 'stock-low', level: 'now', stockId: 's1', vars: { name: 'Feed', unit: 'kg', left: 80 } },
    { id: 'not-written', level: 'soon', flockId: 'f1', birdType: 'broiler', shedNo: 1, vars: { day: '2026-12-23' } },
  ],
};
const server = vi.fn<(method: string, path: string, body: unknown, authorization: string) => { status?: number; body: object }>();

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
  window.localStorage.setItem('farm.assistant.voice', 'off');
  calc.mockImplementation(async (config, assumptions) => sampleResult(config, assumptions));
  server.mockImplementation(() => ({ body: { manager: farm } }));
  vi.stubGlobal('fetch', vi.fn(async (input: string, init: RequestInit = {}) => {
    const path = String(input).replace(/^https?:\/\/[^/]+/, '');
    if (!/^\/api\/(manager|worker)/.test(path)) return new Response(JSON.stringify({ success: true }), { status: 200 });
    const { status = 200, body } = server(init.method ?? 'GET', path, init.body ? JSON.parse(String(init.body)) : undefined, new Headers(init.headers).get('Authorization') ?? '');
    return new Response(JSON.stringify({ success: status < 400, ...body }), { status });
  }));
});

const openToday = (search = '') => {
  saveDraft(SAMPLE_CONFIG);
  saveOpenFarm({ id: FARM, owner: null, onServer: true, updatedAt: '2026-12-24T00:00:00Z', dirty: false, name: 'Nagpur', config: SAMPLE_CONFIG, assumptions: {}, loanTerms: null });
  return renderFarm(`/farm/today${search}`, { signedIn: true });
};
const changes = () => server.mock.calls.filter(([method]) => method !== 'GET').map(([method, path, body]) => [method, path.replace(`/api/manager/${FARM}`, ''), body]);

describe('Today, for the farmer', () => {
  it('shows what needs attention, counts it on the tab, and leads to what settles it', async () => {
    openToday();
    const alerts = within(await screen.findByTestId('work-alerts'));
    expect(alerts.getByRole('link', { name: /Little left: Feed, 80 kg/ })).toHaveAttribute('href', '/farm/today?do=stock');
    expect(alerts.getByRole('link', { name: /Nothing was written for 23 Dec/ })).toHaveAttribute('href', '/farm/today?do=day&flock=f1&day=2026-12-23');
    expect(screen.getByTestId('waiting-bottom')).toHaveTextContent('2');
    expect(screen.getByTestId('flock-card')).toHaveTextContent('996 birds, day 6');
  });

  it('writes a day and comes back', async () => {
    openToday();
    fireEvent.click(await screen.findByRole('link', { name: 'Write today' }));
    fireEvent.change(await screen.findByLabelText('Birds that died'), { target: { value: '3' } });
    fireEvent.blur(screen.getByLabelText('Birds that died'));
    fireEvent.change(screen.getByLabelText('Feed given (kg)'), { target: { value: '42.5' } });
    fireEvent.blur(screen.getByLabelText('Feed given (kg)'));
    expect(screen.queryByLabelText('Eggs')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await screen.findByTestId('flock-card');
    expect(changes()).toEqual([['PUT', '/flocks/f1/days/2026-12-24', { deaths: 3, feedKg: 42.5, eggs: null, note: null }]]);
  });

  it('keeps what was typed when a day is refused, and says why', async () => {
    openToday('?do=day&flock=f1&day=2026-12-22');
    expect(await screen.findByLabelText('Birds that died')).toHaveValue(4);
    server.mockImplementation((method) => (method === 'PUT' ? { status: 400, body: { message: 'x', code: 'too-many-deaths' } } : { body: { manager: farm } }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('That is more birds than there were');
    expect(screen.getByLabelText('Note (if any)')).toHaveValue('Hot');
  });

  it('marks a due vaccination, shows the source, and offers none before its day', async () => {
    openToday('?do=flock&flock=f1');
    fireEvent.click(await screen.findByRole('button', { name: 'Done: RD F1' }));
    await waitFor(() => expect(changes()).toEqual([['PUT', '/flocks/f1/vaccinations/5', undefined]]));
    expect(screen.queryByRole('button', { name: 'Done: IBD' })).toBeNull();
    expect(screen.getByRole('link', { name: 'TNAU' })).toHaveAttribute('href', source.url);
    expect(screen.getByText('A veterinarian sets the final schedule.')).toBeInTheDocument();
  });

  it('offers nothing to do for a flock that has ended', async () => {
    server.mockImplementation(() => ({ body: { manager: { ...farm, alerts: [], flocks: [{ ...flock, closedOn: '2026-12-24' }] } } }));
    openToday('?do=flock&flock=f1');
    expect(await screen.findByText(/996 birds at the end, 4 died/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Done/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'End this flock' })).toBeNull();
  });

  it('deletes a flock only after asking again', async () => {
    openToday('?do=flock&flock=f1');
    fireEvent.click(await screen.findByRole('button', { name: 'Delete this flock' }));
    expect(changes()).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Yes, delete' }));
    await waitFor(() => expect(changes()).toEqual([['DELETE', '/flocks/f1', undefined]]));
  });

  it('starts the first flock in the free shed', async () => {
    server.mockImplementation(() => ({ body: { manager: { ...farm, flocks: [], alerts: [], stock: [] } } }));
    openToday();
    fireEvent.click(await screen.findByRole('link', { name: 'New chicks came' }));
    fireEvent.change(await screen.findByLabelText('How many chicks'), { target: { value: '900' } });
    fireEvent.blur(screen.getByLabelText('How many chicks'));
    fireEvent.change(screen.getByLabelText('The day they came'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(changes()).toEqual([['POST', '/flocks', { birdType: 'broiler', shedNo: 1, placedOn: '2026-12-20', birdsPlaced: 900 }]]));
  });

  it.each([
    ['keeps a typed number of chicks', '900', 900],
    ['fills in what the other shed holds while nothing is typed', null, null],
  ])('when another shed is chosen, %s', async (_, typed, expected) => {
    server.mockImplementation(() => ({ body: { manager: { ...farm, kinds: [{ birdType: 'broiler', sheds: 2, eggs: false }], flocks: [], alerts: [], stock: [] } } }));
    openToday();
    fireEvent.click(await screen.findByRole('link', { name: 'New chicks came' }));
    const count = await screen.findByLabelText('How many chicks');
    const filled = Number((count as HTMLInputElement).value);
    if (typed) {
      fireEvent.change(count, { target: { value: typed } });
      fireEvent.blur(count);
    }
    fireEvent.click(screen.getByRole('radio', { name: /shed 2/ }));
    expect(screen.getByLabelText('How many chicks')).toHaveValue(expected ?? filled);
  });

  it('writes stock that came in', async () => {
    openToday('?do=stock');
    const item = within(await screen.findByTestId('stock-item'));
    expect(item.getByRole('button', { name: 'Came in' })).toBeDisabled();
    fireEvent.click(item.getAllByRole('button', { name: /^More/ })[0]);
    fireEvent.click(item.getByRole('button', { name: 'Came in' }));
    await waitFor(() => expect(changes()).toEqual([['POST', '/stock/s1/moves', { change: 50 }]]));
  });

  it('shows a worker’s link once, with the code where the website never gets it', async () => {
    openToday('?do=workers');
    fireEvent.change(await screen.findByLabelText('The worker\'s name'), { target: { value: 'Ramu' } });
    server.mockImplementation(() => ({ body: { manager: farm, code: 'secret-code-of-the-link' } }));
    fireEvent.click(screen.getByRole('button', { name: 'Make a link' }));
    expect(await screen.findByLabelText('Send this link to Ramu')).toHaveValue(`${window.location.origin}/join#secret-code-of-the-link`);
    expect(changes()).toEqual([['POST', '/workers', { name: 'Ramu' }]]);
  });

  it('asks a visitor for an account, and asks the server nothing', async () => {
    renderFarm('/demo/today');
    expect(await screen.findByText(/kept for your own farm/)).toBeInTheDocument();
    expect(server).not.toHaveBeenCalled();
  });

  it('says when the work could not be loaded, and tries again', async () => {
    server.mockImplementation(() => ({ status: 500, body: { message: 'x' } }));
    openToday();
    const again = await screen.findByRole('button', { name: /try again|retry/i }, { timeout: 5000 });
    server.mockImplementation(() => ({ body: { manager: farm } }));
    fireEvent.click(again);
    expect(await screen.findByTestId('flock-card')).toBeInTheDocument();
  });
});

describe('a worker’s phone', () => {
  const day: WorkerDay = { today: farm.today, worker: 'Ramu', farm: 'Nagpur farm', flocks: [flock], stock: farm.stock, alerts: farm.alerts };
  const open = (path: string) =>
    render(
      <MemoryRouter initialEntries={[path]}>
        <QueryClientProvider client={new QueryClient()}>
          <I18nProvider>
            <Routes>
              <Route path="/join" element={<JoinScreen />} />
              <Route path="/work" element={<WorkerScreen />} />
            </Routes>
          </I18nProvider>
        </QueryClientProvider>
      </MemoryRouter>
    );

  it('joins with a tap, forgets the code, and shows the work', async () => {
    server.mockImplementation((method, path) => ({ body: path.endsWith('/join') ? { key: 'the-key-of-this-phone' } : { work: day } }));
    window.history.replaceState(null, '', '/join#one-time-code');
    open('/join');
    // Opening the link does not use it up.
    expect(server).not.toHaveBeenCalled();
    expect(window.location.hash).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Join the farm' }));
    expect(await screen.findByRole('heading', { name: 'Hello, Ramu' })).toBeInTheDocument();
    expect(server.mock.calls[0].slice(0, 3)).toEqual(['POST', '/api/worker/join', { code: 'one-time-code' }]);
    expect(server.mock.calls[1][3]).toBe('Worker the-key-of-this-phone');
    expect(document.body.textContent).not.toMatch(/₹/);
  });

  it('says so when the link was used, or the worker was taken off', async () => {
    window.history.replaceState(null, '', '/join#used');
    server.mockImplementation(() => ({ status: 410, body: { message: 'x', code: 'link-over' } }));
    const { unmount } = open('/join');
    fireEvent.click(screen.getByRole('button', { name: 'Join the farm' }));
    expect(await screen.findByText(/Ask the farmer for a new one/)).toBeInTheDocument();
    unmount();
    window.localStorage.setItem('farm.work.v1', 'old');
    server.mockImplementation(() => ({ status: 401, body: { message: 'x', code: 'not-on-farm' } }));
    open('/work');
    expect(await screen.findByText(/not on this farm any more/, {}, { timeout: 5000 })).toBeInTheDocument();
  });
});

describe('small rules', () => {
  it('offers only days that can be written', () => {
    expect(openDays('2026-12-24', 1)).toEqual(['2026-12-24', '2026-12-23']);
    expect(openDays('2026-12-24', 40)).toHaveLength(8);
  });
  it('writes days with the same digits as every other number', () => {
    expect(dayName('2026-12-24', 'mr')).toMatch(/^24 /);
    expect(dayName('2026-12-24', 'hi')).toMatch(/^24 /);
  });
  it('puts the alerts over the sheds they are about', () => {
    const houses = [{ id: 'h1', birdType: 'layer-cage', shedCount: 2 }, { id: 'h2', birdType: 'broiler', shedCount: 1 }, { id: 'h3', birdType: 'desi', shedCount: 1 }] as const;
    const marks = alertsByHouse([...farm.alerts, { id: 'ready', level: 'soon', birdType: 'desi', vars: {} }], houses, 'h1');
    expect([...marks]).toEqual([['h1', { count: 1, level: 'now' }], ['h2', { count: 1, level: 'soon' }], ['h3', { count: 1, level: 'soon' }]]);
  });

  it('gives two houses of one bird their own alerts, by the numbers their sheds have through both', () => {
    // Sheds 1 and 2 are h2's, 3 to 5 are h10's, whichever is open. h2 stands before h10.
    const houses = [{ id: 'h2', birdType: 'broiler', shedCount: 2 }, { id: 'h10', birdType: 'broiler', shedCount: 3 }] as const;
    const about = (shedNo: number | undefined, level: 'now' | 'soon') => ({ id: 'ready' as const, level, birdType: 'broiler' as const, shedNo, vars: {} });
    const marks = alertsByHouse([about(1, 'soon'), about(2, 'soon'), about(3, 'now'), about(9, 'soon')], houses, 'h10');
    expect(marks.get('h2')).toEqual({ count: 2, level: 'soon' });
    expect(marks.get('h10')).toEqual({ count: 2, level: 'now' });
    // Stock, and an alert with no shed, stand over the open house (of that bird).
    const loose = alertsByHouse([{ id: 'stock-low', level: 'now', stockId: 's', vars: {} }, about(undefined, 'soon')], houses, 'h10');
    expect([...loose]).toEqual([['h10', { count: 2, level: 'now' }]]);
  });

  it('keeps a house whose id is a word of the language apart, and drops alerts about birds no house keeps', () => {
    const houses = [{ id: 'valueOf', birdType: 'broiler', shedCount: 1 }] as const;
    const marks = alertsByHouse([{ id: 'ready', level: 'soon', birdType: 'broiler', shedNo: 1, vars: {} }, { id: 'ready', level: 'now', birdType: 'desi', vars: {} }], houses, 'valueOf');
    expect([...marks]).toEqual([['valueOf', { count: 1, level: 'soon' }]]);
  });
  it('is opened by voice in every language', () => {
    for (const said of ['Show today', 'open the stock', 'आज का काम दिखाओ', 'स्टॉक दिखाओ', 'आजचे काम दाखव', 'लसी दाखवा']) expect(readPlace(said), said).toBe('today');
    expect(readPlace('show me the water')).toBe('water');
  });
});
