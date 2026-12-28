import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { clearGuestFarm, guestFarmFromPlan, loadGuestFarm, saveGuestFarm } from '@/lib/guestFarm';
import { saveDraft } from '@/lib/configPersistence';
import type { PlanSummary } from '@/types/plan';
import { plan, request } from './fixtures/guestPlan';
import { PUNE, renderFarm } from './helpers/renderFarm';

const LAND_FITS_TEXT = 'The farm fits on your land.';
const NAME = 'This is your suggested farm';
const CONSENT = /Above 5,000 birds you need consent/;
const BACKYARD = /A backyard flock this small needs no bank loan/;
const LENGTH_DEFAULT = /Sheds are kept to \d+ m long/;

// The fixture plan has planner-default lengths with 2 sheds, so the "plain" farm sets its own length.
const plain = { ...plan, shedLengthSource: 'land' } as unknown as PlanSummary;

const guest = (over: Partial<Parameters<typeof guestFarmFromPlan>[0]> = {}) =>
  guestFarmFromPlan({ plan: plain, goal: { reached: true, limits: [] }, showGoal: false, request, loan: null, ...over });

const openNote = async () => screen.findByRole('region', { name: NAME }, { timeout: 3000 });

afterEach(() => {
  clearGuestFarm();
  window.localStorage.clear();
});

describe('WelcomeNote', () => {
  it('greets the visitor beside the model with the suggested farm, and Close hides it for good', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm');
    const note = await openNote();
    expect(note).toHaveTextContent(/2 sheds, 5,166 birds/);
    fireEvent.click(within(note).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('region', { name: NAME })).toBeNull();
    expect(loadGuestFarm()?.welcome).toBeNull();
  });

  it('keeps Close ahead of the words, easy to tap, and the 3D farm uncovered', async () => {
    saveGuestFarm(guest({ showGoal: true, goal: { reached: false, limits: [{ code: 'income-short', monthlyProfitInr: 12000, incomeMonthlyInr: 20000 }] } }));
    renderFarm('/start/farm');
    const note = await openNote();
    const close = within(note).getByRole('button', { name: 'Close' });
    const body = within(note).getByTestId('welcome-body');
    expect(body.contains(close)).toBe(false);
    expect(screen.getByRole('region', { name: '3D view' }).contains(note)).toBe(false);
    expect(close.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(close).toHaveClass('h-11', 'min-w-11');
  });

  it('lists what kept the farm from the goal when the farmer gave one', async () => {
    saveGuestFarm(guest({ showGoal: true, goal: { reached: false, limits: [{ code: 'income-short', monthlyProfitInr: 12000, incomeMonthlyInr: 20000 }] } }));
    renderFarm('/start/farm');
    const note = await openNote();
    expect(within(note).getByRole('list')).toBeInTheDocument();
  });

  it('says the farm fits the land when the farmer gave land', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm');
    expect(await openNote()).toHaveTextContent(LAND_FITS_TEXT);
  });

  it('shows the land needed and the land the farmer has, as the old land card did', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm');
    const note = await openNote();
    expect(note).toHaveTextContent('Land needed');
    expect(note).toHaveTextContent(/a square plot of 26,910 sq ft \(about 0\.62 acres, 0\.25 hectares\)/);
    expect(note).toHaveTextContent('Your land');
    expect(note).toHaveTextContent('43,560 sq ft (about 1.00 acres, 0.40 hectares)');
    expect(note).toHaveTextContent(LAND_FITS_TEXT);
  });

  it('works out the land needed for a farm stored before the land was kept on it', async () => {
    const stored = guest();
    const { neededSqm: _n, kept: _k, ...land } = stored.welcome!.land!;
    const { land: _land, ...config } = stored.config;
    window.localStorage.setItem('farm.guest.v1', JSON.stringify({ v: 1, farm: { ...stored, config, welcome: { ...stored.welcome, land } } }));
    renderFarm('/start/farm');
    const note = await openNote();
    expect(note).toHaveTextContent(LAND_FITS_TEXT);
    // Worked out after the note is drawn.
    await waitFor(() => expect(note).toHaveTextContent(/a square plot of 26,910 sq ft/));
    expect(note).toHaveTextContent('43,560 sq ft');
  });

  it('says "1 shed" for a single shed, and shows no length note for the planner default with one shed', async () => {
    saveGuestFarm(guest({ plan: { ...plan, shedCount: 1, config: { ...plan.config, shedCount: 1 } } as unknown as PlanSummary }));
    renderFarm('/start/farm');
    const note = await openNote();
    expect(note).toHaveTextContent(/1 shed, 2,583 birds/);
    expect(note).not.toHaveTextContent(LENGTH_DEFAULT);
  });

  it('opens with no note, and no crash, when the stored welcome is malformed', async () => {
    const stored = guest();
    window.localStorage.setItem('farm.guest.v1', JSON.stringify({ v: 1, farm: { ...stored, welcome: { ...stored.welcome, limits: 'x' } } }));
    renderFarm('/start/farm');
    await screen.findByTestId('viewer', {}, { timeout: 3000 });
    expect(screen.queryByRole('region', { name: NAME })).toBeNull();
  });

  it('never shows on /farm', async () => {
    saveDraft(PUNE);
    renderFarm('/farm');
    await screen.findByTestId('viewer', {}, { timeout: 3000 });
    expect(screen.queryByRole('region', { name: NAME })).toBeNull();
  });

  it('shows the consent note when consent is required', async () => {
    saveGuestFarm(guest({ plan: { ...plain, consentRequired: true } as unknown as PlanSummary }));
    renderFarm('/start/farm');
    const note = await openNote();
    expect(note).toHaveTextContent(CONSENT);
    expect(note).not.toHaveTextContent(BACKYARD);
  });

  it('shows the backyard note for a backyard flock', async () => {
    saveGuestFarm(guest({ plan: { ...plain, housingSystem: 'backyard' } as unknown as PlanSummary }));
    renderFarm('/start/farm');
    const note = await openNote();
    expect(note).toHaveTextContent(BACKYARD);
    expect(note).not.toHaveTextContent(CONSENT);
  });

  it('shows the shed-length note when the planner chose the length and there are several sheds', async () => {
    saveGuestFarm(guest({ plan }));
    renderFarm('/start/farm');
    expect(await openNote()).toHaveTextContent(LENGTH_DEFAULT);
  });

  it('shows none of the three notes for a plain farm', async () => {
    saveGuestFarm(guest());
    renderFarm('/start/farm');
    const note = await openNote();
    expect(note).not.toHaveTextContent(CONSENT);
    expect(note).not.toHaveTextContent(BACKYARD);
    expect(note).not.toHaveTextContent(LENGTH_DEFAULT);
  });

  it('opens a farm stored before the notes existed with none of them', async () => {
    const stored = guest();
    const { notes: _notes, ...welcome } = stored.welcome!;
    window.localStorage.setItem('farm.guest.v1', JSON.stringify({ v: 1, farm: { ...stored, welcome } }));

    renderFarm('/start/farm');
    const note = await openNote();
    expect(note).not.toHaveTextContent(CONSENT);
  });
});
